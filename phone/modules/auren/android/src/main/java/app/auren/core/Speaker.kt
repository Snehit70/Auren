package app.auren.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.system.Os
import android.util.Log
import app.auren.core.phonon.PhononTTS
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Where the phone's own voice stands. Until [Ready], replies are read with Android's TextToSpeech. */
sealed interface VoiceStatus {
    /** This phone can't run it (not arm64 with dotprod and fp16, or the app was built without the library). */
    data class Unsupported(val why: String) : VoiceStatus
    data object Missing : VoiceStatus
    data class Downloading(val done: Long, val total: Long) : VoiceStatus
    data object Loading : VoiceStatus
    data object Ready : VoiceStatus
    data class Failed(val why: String) : VoiceStatus
}

/** What is being read aloud: the reply [id], and where in its text the sentence being said is. */
data class Reading(val id: String, val from: Int, val to: Int, val paused: Boolean = false)

/**
 * Reads replies aloud on the phone, a sentence at a time, so the app can mark the one being said and Pause can
 * go on from it. With Phonon: the model and the four voices are downloaded once into the app's files
 * (Voices.FILES, each checked against its pinned SHA-256), loaded once, and every sentence is synthesized on one
 * background thread and streamed to an AudioTrack, which starts on the first chunk. [stop] (Stop, a new turn)
 * silences it at once. Until Phonon is ready, Android's TextToSpeech reads them.
 */
class Speaker(private val app: Context) {
    private val _status = MutableStateFlow<VoiceStatus>(VoiceStatus.Missing)
    val status: StateFlow<VoiceStatus> = _status
    private val _speaking = MutableStateFlow(false)
    val speaking: StateFlow<Boolean> = _speaking
    private val _reading = MutableStateFlow<Reading?>(null)
    val reading: StateFlow<Reading?> = _reading
    /** Why the last reply wasn't read: "loading" or "none" (no voice on this phone); "" when it was. */
    private val _silent = MutableStateFlow("")
    val silent: StateFlow<String> = _silent

    private class Job(val id: String, val pieces: List<Piece>, val voice: String)
    @Volatile private var job: Job? = null
    @Volatile private var at = 0                     // the sentence of [job] being said

    /** Every call into Phonon, the download and the load run here, one at a time, as the library needs. */
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "phonon").apply { priority = Thread.MAX_PRIORITY } }
    /** Bumped by every speak and stop: an utterance whose number is no longer current stops at its next chunk. */
    private val turn = AtomicInteger()
    @Volatile private var busy = false               // a download or load is queued or running
    @Volatile private var cancelled = false          // the download is to stop
    @Volatile private var tts: PhononTTS? = null
    @Volatile private var track: AudioTrack? = null
    private var voice: String? = null                // the voice Phonon is set to (worker thread only)
    private val dir = File(app.filesDir, "phonon")
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    private val installer = Installer(dir, Voices.FILES, ::fetch)
    private val audio = app.getSystemService(AudioManager::class.java)
    private val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attrs).build()
    private var android: TextToSpeech? = null
    private var androidReady = false
    private var androidGone = false                  // this phone has no TextToSpeech that works

    init {
        val why = unsupported()
        if (why != null) _status.value = VoiceStatus.Unsupported(why)
    }

    /** Why this phone can't run Phonon, or null. Checked before the library is touched: on a CPU without the
     *  instructions it was built for, it would crash rather than fail. */
    private fun unsupported(): String? {
        if ("arm64-v8a" !in Build.SUPPORTED_ABIS) return "needs a 64-bit ARM phone"
        val features = try {
            File("/proc/cpuinfo").readLines().firstOrNull { it.startsWith("Features") }.orEmpty()
        } catch (e: IOException) {
            ""
        }
        if (!features.split(' ', '\t').containsAll(listOf("asimddp", "asimdhp"))) return "this phone's CPU is too old"
        return try {
            System.loadLibrary("ptts_ffi")
            null
        } catch (e: Throwable) {
            "this build of the app doesn't include it"
        }
    }

    /**
     * Download (the first time) and load Phonon in the background, unless it is ready or on its way. Only
     * when the user asked for it: it is a big download (a stopped one goes on from where it was).
     * [threads] is RAYON_NUM_THREADS, read once per process at the first load.
     */
    fun prepare(threads: Int = THREADS) {
        val s = _status.value
        if (s is VoiceStatus.Unsupported || s is VoiceStatus.Ready || busy) return
        busy = true
        cancelled = false
        worker.execute {
            try {
                if (!installer.ready()) {
                    val total = installer.total
                    _status.value = VoiceStatus.Downloading(0, total)
                    val t0 = SystemClock.elapsedRealtime()
                    installer.install({
                        if (cancelled) throw IOException(CANCELLED)
                        _status.value = VoiceStatus.Downloading(it, total)
                    })
                    Log.i(TAG, "downloaded and checked $total bytes in ${SystemClock.elapsedRealtime() - t0} ms")
                }
                _status.value = VoiceStatus.Loading
                Os.setenv("RAYON_NUM_THREADS", threads.toString(), true)
                val t0 = SystemClock.elapsedRealtime()
                val loaded = PhononTTS(dir.path, "en")
                val missing = Voices.ALL.map { it.name } - loaded.voices.toSet()
                if (missing.isNotEmpty()) {
                    loaded.close()
                    throw IllegalStateException("the model has no ${missing.joinToString()}")
                }
                tts = loaded
                Log.i(TAG, "loaded with $threads threads in ${SystemClock.elapsedRealtime() - t0} ms")
                _status.value = VoiceStatus.Ready
            } catch (t: Throwable) {
                Log.w(TAG, "Phonon isn't ready", t)
                _status.value = if (cancelled) VoiceStatus.Missing else VoiceStatus.Failed(t.message ?: t.javaClass.simpleName)
            } finally {
                busy = false
            }
        }
    }

    /** Load Phonon if it is downloaded already; never downloads. */
    fun wake() {
        if (_status.value is VoiceStatus.Missing) worker.execute { if (installer.ready()) prepare() }
    }

    /** Stop the download. What came so far stays, and the next one goes on from there. */
    fun cancelDownload() {
        cancelled = true
    }

    /** Delete the downloaded voices. */
    fun remove() {
        stop()
        cancelled = true
        worker.execute {
            tts?.close()
            tts = null
            voice = null
            dir.deleteRecursively()
            if (_status.value !is VoiceStatus.Unsupported) _status.value = VoiceStatus.Missing
        }
    }

    private fun fetch(url: String, offset: Long): Fetched {
        val req = Request.Builder().url(url).apply { if (offset > 0) header("Range", "bytes=$offset-") }.build()
        val r = http.newCall(req).execute()
        if (!r.isSuccessful) {
            r.close()
            throw IOException("the download got HTTP ${r.code}")
        }
        val body = r.body ?: throw IOException("the download was empty")
        return Fetched(body.byteStream(), r.code == 206)
    }

    /** Read [text], the reply [id], in [voice] (one of Voices.ALL), cutting off whatever was being read. */
    fun speak(id: String, text: String, voice: String) {
        val pieces = Sentences.split(text)
        if (pieces.isEmpty()) {
            stop()
            return
        }
        job = Job(id, pieces, voice)
        say(0)
    }

    /** Stop where it is; [resume] goes on from the start of that sentence. */
    fun pause() {
        val r = _reading.value ?: return
        if (r.paused) return
        turn.incrementAndGet()
        silence()
        _reading.value = r.copy(paused = true)
    }

    fun resume() {
        if (_reading.value?.paused == true) say(at)
    }

    private fun say(first: Int) {
        val j = job ?: return
        val my = turn.incrementAndGet()
        silence()
        now(j, first)
        _silent.value = ""
        val phonon = tts
        if (phonon == null || _status.value != VoiceStatus.Ready) {
            fallback(j, first, my)
            return
        }
        _speaking.value = true
        worker.execute {
            if (turn.get() != my) return@execute
            try {
                play(phonon, j, first, my)
            } catch (t: Throwable) {
                Log.w(TAG, "Phonon couldn't read that", t)
                if (turn.get() == my) fallback(j, at, my)
                return@execute
            }
            if (turn.get() == my) over()
        }
    }

    private fun now(j: Job, i: Int) {
        at = i
        j.pieces[i].let { _reading.value = Reading(j.id, it.from, it.to) }
    }

    private fun over() {
        _speaking.value = false
        _reading.value = null
        audio.abandonAudioFocusRequest(focus)
    }

    /** Synthesize into the AudioTrack, starting it on the first chunk, then let it play out. Worker thread. */
    private fun play(phonon: PhononTTS, j: Job, first: Int, my: Int) {
        if (j.voice != voice) {
            phonon.setVoice(j.voice)
            voice = j.voice
        }
        val t = track ?: newTrack().also { track = it }
        t.pause()
        t.flush()                          // a chunk a stopped utterance wrote after its stop
        val base = t.playbackHeadPosition.toLong() and 0xFFFFFFFFL
        var written = 0L
        val starts = ArrayList<Long>()     // the sample each sentence starts at: what is heard lags what is made
        fun heard() = (t.playbackHeadPosition.toLong() and 0xFFFFFFFFL) - base
        fun mark() {
            val i = first + maxOf(0, starts.indexOfLast { it <= heard() })
            if (i != at && turn.get() == my) now(j, i)
        }
        for (i in first until j.pieces.size) {
            if (turn.get() != my) return
            starts += written
            phonon.speak(j.pieces[i].say) { pcm ->
                if (turn.get() != my) return@speak false
                if (written == 0L) {
                    audio.requestAudioFocus(focus)
                    t.play()
                }
                var off = 0
                while (off < pcm.size) {
                    if (turn.get() != my) return@speak false
                    val n = t.write(pcm, off, pcm.size - off, AudioTrack.WRITE_NON_BLOCKING)
                    if (n < 0) throw IllegalStateException("AudioTrack.write gave $n")
                    off += n
                    if (n == 0) Thread.sleep(10)          // the buffer is full: it drains in real time
                    mark()
                }
                written += pcm.size
                true
            }
        }
        // Wait for the tail to play out, so "speaking" ends when the sound does.
        val deadline = SystemClock.elapsedRealtime() + written * 1000 / RATE + 2_000
        while (turn.get() == my && written > 0 && SystemClock.elapsedRealtime() < deadline && heard() < written) {
            mark()
            Thread.sleep(20)
        }
        if (turn.get() == my) t.stop()
    }

    private fun newTrack(): AudioTrack {
        val min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
        return AudioTrack.Builder().setAudioAttributes(attrs)
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(RATE)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STREAM)
            .setBufferSizeInBytes(maxOf(min * 2, RATE * 4 / 2))     // half a second of floats
            .build()
    }

    /** Stop reading now: Stop, a new turn, reading aloud turned off. */
    fun stop() {
        turn.incrementAndGet()
        job = null
        silence()
        _reading.value = null
    }

    private fun silence() {
        track?.let { t ->
            try {
                t.pause()
                t.flush()
            } catch (e: IllegalStateException) {
            }
        }
        android?.stop()
        _speaking.value = false
        audio.abandonAudioFocusRequest(focus)
    }

    private var onReady = {}                         // what waits for Android's voice to start, the newest only

    /** Android's own voice, while Phonon isn't ready or failed on this text. */
    private fun fallback(j: Job, first: Int, my: Int) {
        main.post {
            if (turn.get() != my) return@post
            if (androidGone) return@post mute(my)
            onReady = { if (turn.get() == my) if (androidReady) queue(j, first, my) else mute(my) }
            if (android == null) {
                android = TextToSpeech(app) { status ->
                    androidReady = status == TextToSpeech.SUCCESS
                    androidGone = !androidReady
                    onReady()
                }.apply { setOnUtteranceProgressListener(progress) }
            } else if (androidReady) onReady()
        }
    }

    /** Nothing can read it: the reply is text only, and the app says why. */
    private fun mute(my: Int) {
        if (turn.get() != my) return
        val s = _status.value
        _silent.value = if (s is VoiceStatus.Loading || s is VoiceStatus.Downloading) "loading" else "none"
        over()
    }

    private fun queue(j: Job, first: Int, my: Int) {
        _speaking.value = true
        audio.requestAudioFocus(focus)
        for (i in first until j.pieces.size) {
            android?.speak(j.pieces[i].say, if (i == first) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "$my/$i")
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val progress = object : UtteranceProgressListener() {
        private fun mine(id: String) = id.substringBefore('/').toIntOrNull() == turn.get()

        override fun onStart(utteranceId: String) {
            val j = job ?: return
            val i = utteranceId.substringAfter('/').toIntOrNull() ?: return
            if (mine(utteranceId) && i in j.pieces.indices) now(j, i)
        }

        override fun onDone(utteranceId: String) {
            val n = job?.pieces?.size ?: return
            if (mine(utteranceId) && utteranceId.substringAfter('/').toIntOrNull() == n - 1) over()
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String) {
            if (mine(utteranceId)) over()
        }
    }

    companion object {
        private const val TAG = "AurenVoice"
        private const val CANCELLED = "cancelled"
        const val RATE = 24_000
        /** Phonon's own Android engine uses 2: one thread per core is too many on big.LITTLE phones. */
        const val THREADS = 2
    }
}
