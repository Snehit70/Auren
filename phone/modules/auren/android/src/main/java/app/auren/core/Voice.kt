package app.auren.core

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okio.ByteString.Companion.toByteString
import org.json.JSONObject

/**
 * Talking: one recording at a time ([talk]), hands-free as a conversation of them ([hands]), and reading
 * replies aloud. The PC listens and turns the sound into words; this phone sends the microphone and shows
 * what came back.
 */
object Voice {
    /**
     * [mode]: hold (the button is down), locked (until Send) or hands (the PC notices the end by itself).
     * [state]: starting (no sound yet), live, finishing (waiting for the last words) or limit (two minutes).
     */
    class Talk(val id: String, var mode: String, var state: String, var text: String, var since: Long,
               val over: Boolean)               // a question was open when it began, so it's about that question

    var talk: Talk? = null
        private set
    var hands = false
        private set
    var muted = false
        private set
    var mutedAt = 0L
        private set
    /** Why hands-free ended, until the user has seen it: quiet, error, desk, link, muted, call, mic, android. */
    var ended = ""
        private set
    /** The headphones went and took the voice with them: reading waits for the user. */
    var unplugged = false
        private set
    var headset = ""                                    // what the sound goes to, when it isn't the phone itself
        private set

    private var mic: Mic? = null
    private val modes = LinkedHashMap<String, String>() // the last recordings' modes, for replies whose line is missing
    private var lost: Pair<String, String>? = null      // a finished recording whose words weren't in when the link went
    private var next: Job? = null                       // the pause before hands-free listens again
    private var hush: Job? = null                       // two minutes muted
    private var stuck: Job? = null                      // a voice that never starts
    private var want = 0L                               // the tile or a shortcut asked to talk, and until when
    private var wantJob: Job? = null
    @Volatile private var level = 0f
    private var levels: Job? = null

    private val r get() = Remote
    private val am by lazy { r.app.getSystemService(Context.AUDIO_SERVICE) as AudioManager }

    fun init() {
        if (r.store.on(Store.HANDS_ON)) {               // still set: Android stopped the app in the middle of it
            r.store.turn(Store.HANDS_ON, false)
            ended = "android"
        }
        am.registerAudioDeviceCallback(object : AudioDeviceCallback() {
            override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = devices(added)
            override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = devices(emptyArray())
        }, Handler(Looper.getMainLooper()))
        ContextCompat.registerReceiver(r.app, object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = noisy()
        }, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
        if (Build.VERSION.SDK_INT >= 31) {
            am.addOnModeChangedListener(ContextCompat.getMainExecutor(r.app)) { if (inCall(it)) call() }
        }
    }

    val allowed get() = ContextCompat.checkSelfPermission(r.app, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    fun sourceOf(id: String) = if (modes[id] == "hands") "handsfree" else "voice"

    /** What hands-free is at: link, muted, starting, listening, finishing, speaking, question, working or next. */
    val phase: String get() = when {
        !hands -> ""
        !r.connected -> "link"
        talk != null -> if (talk?.state == "live") "listening" else talk?.state.orEmpty()
        reading -> "speaking"
        muted -> "muted"
        Questions.waiting -> "question"
        Requests.own != null || r.pc.active || r.pc.origin != null -> "working"
        else -> "next"
    }

    private val reading get() = r.speaker.reading.value?.paused == false

    // --- one recording -----------------------------------------------------------------------------------

    /**
     * Listen. "ok", or why not: offline, busy (the PC is at something else), mine (this phone's own request is
     * running), question (an older PC would take the words as the answer), permission, call or mic (another
     * app has the microphone).
     */
    fun start(mode: String): String {
        if (!r.connected) return "offline"
        if (talk != null) return "busy"
        if (Requests.own != null) return "mine"
        if (r.pc.origin != null || !r.pc.idle) return "busy"
        if (r.pc.open != null && !r.proto2) return "question"
        if (!allowed) return "permission"
        if (inCall(am.mode)) return "call"
        r.speaker.stop()
        unplugged = false
        ended = ""
        val t = Talk(r.newId(), mode, "starting", "", r.now(), over = r.pc.open != null)
        val ws = r.socket ?: return "offline"
        val m = Mic(
            onChunk = { ws.send(it.toByteString()) },
            onLevel = { level = it },
            onLive = { r.scope.launch { live(t) } },
            onLost = { r.scope.launch { if (talk === t) fail("mic") } },
        )
        if (!r.send(Outgoing.talkStart(t.id, handsFree = mode == "hands", hold = mode != "hands"))) return "offline"
        if (!m.start()) {
            discard(t)
            return "mic"
        }
        mic = m
        talk = t
        modes[t.id] = mode
        while (modes.size > 40) modes.remove(modes.keys.first())
        meter()
        r.touch()
        return "ok"
    }

    private fun live(t: Talk) {
        if (talk !== t || t.state != "starting") return
        t.state = "live"
        t.since = r.now()
        r.feel.play(Cue.LISTENING, sound = t.mode == "hands")
        r.touch()
    }

    /** The microphone's level, ten times a second: too often for [Mirror]. */
    private fun meter() {
        levels?.cancel()
        levels = r.scope.launch {
            while (mic != null) {
                if (r.visible) Mirror.event("level", JSONObject().put("level", level.toDouble()))
                delay(100)
            }
        }
    }

    fun lock() {
        val t = talk ?: return
        if (t.mode != "hold") return
        t.mode = "locked"
        r.feel.play(Cue.LOCK)
        r.touch()
    }

    /** Send what was said. [draft]: only write it down, for the text field. So does a question that opened meanwhile. */
    fun send(draft: Boolean = false) {
        val t = talk ?: return
        if (t.state == "starting") {                    // let go before any sound came in: there is nothing to send
            drop("short")
            return
        }
        if (t.state != "live" && t.state != "limit") return
        t.state = "finishing"
        val m = mic
        mic = null
        val stop = Outgoing.talkStop(r.proto2 && (draft || (r.pc.open != null && !t.over)))
        if (m == null) r.send(stop) else m.stop { r.send(stop) }
        r.touch()
    }

    /** Throw the recording away. [why] is told once: short, left, call, question. */
    fun drop(why: String = "") {
        val t = talk ?: return
        mic?.stop()
        mic = null
        discard(t)
        over()
        if (why.isNotEmpty()) Mirror.note(why)
    }

    private fun discard(t: Talk) {
        if (!r.proto2) r.send(Outgoing.cancel())
        else {
            r.send(Outgoing.talkDiscard())
            if (t.state == "finishing") r.send(Outgoing.cancel(request = t.id))      // the listening part may be over
        }
    }

    private fun over() {
        mic?.stop()
        mic = null
        talk = null
        r.touch()
    }

    private fun fail(why: String, text: String = "") {
        val handsFree = talk?.mode == "hands"
        talk?.let { if (it.state != "finishing") discard(it) }
        over()
        r.feel.play(Cue.ERROR)
        if (handsFree || hands) end(if (why == "mic") "mic" else "error") else Mirror.note(why, text)
    }

    private fun heard(t: Talk, text: String) {
        Requests.said(t.id, text, if (t.mode == "hands") "handsfree" else "voice", t.since)
        over()
    }

    private fun nothing(t: Talk, why: String) {
        over()
        if (t.mode == "hands") end("quiet") else Mirror.note(if (why == "too short") "short" else "nothing")
    }

    // --- what the PC says about it -------------------------------------------------------------------------

    fun ack(m: Incoming.Ack): Boolean {
        val t = talk
        if (m.id.isNotEmpty() && m.id != t?.id) return false
        if (m.status == "not running") return false
        if (t == null) return m.id.isEmpty()
        val heard = m.heard
        when {
            m.busy -> busy(t.id, "")
            heard != null -> heard(t, heard)
            m.status == "heard nothing" || m.status == "too short" -> nothing(t, m.status)
            m.status == "cancelled" || m.status == "discarded" || m.status == "not listening" -> if (t.state == "finishing") over()
            m.status.startsWith("error") -> fail("error", m.status.removePrefix("error: ").removePrefix("error"))
        }
        return true
    }

    fun busy(id: String, owner: String): Boolean {
        val t = talk ?: return false
        if (t.id != id) return false
        over()
        if (t.mode == "hands") end("desk") else Mirror.note("busy", owner)
        return true
    }

    fun limit(id: String, text: String) {
        val t = talk ?: return
        if (id.isNotEmpty() && t.id != id) return
        mic?.stop()
        mic = null
        t.state = "limit"
        if (text.isNotEmpty()) t.text = text
        if (t.mode == "hands") send() else r.touch()
    }

    fun finished(id: String, fate: Fate) {
        val t = talk
        if (t != null && t.id == id) when (fate.how) {
            "nothing" -> return nothing(t, "")
            "failed" -> return fail("error", fate.text)
            "unknown" -> if (t.state == "finishing" || t.mode == "hands") nothing(t, "") else over()
            else -> over()
        }
        // A request of the conversation that broke ends it: listening on would only meet the same trouble.
        if (hands && fate.how == "failed" && modes[id] == "hands") end("error")
    }

    fun fate(id: String, fate: Fate) {
        val l = lost ?: return
        if (l.first != id) return
        lost = null
        if (fate.how == "never" || fate.how == "nothing" || fate.how == "unknown") Mirror.note("lost")
    }

    /** A recording that was finished but whose words weren't back when the link went: ask about it too. */
    fun adrift(): List<String> = listOfNotNull(lost?.first)

    fun state(before: AurenState, s: AurenState) {
        if (hands && deskTookOver(before, s)) end("desk")
        val t = talk ?: return
        val here = if (s.request.isNotEmpty()) s.request == t.id else s.origin == "phone"
        if (!here) {
            if (s.proto < 2 && before.state == "listening" && s.state != "listening" && t.state != "starting") {
                if (heardNothing(before, s)) nothing(t, s.detail) else over()
            }
            return
        }
        if (s.state == "listening") {
            if (s.detail.isNotEmpty() && s.detail != t.text) t.text = s.detail
        } else if (s.active && s.transcript.isNotBlank()) heard(t, s.transcript)      // the PC sent it by itself, or before the ack
    }

    // --- hands-free -------------------------------------------------------------------------------------------

    /** Start the conversation: "ok", or a reason of [start]'s. It listens as soon as the PC is free. */
    fun begin(): String {
        if (hands) return "ok"
        if (!r.connected) return "offline"
        if (!allowed) return "permission"
        if (inCall(am.mode)) return "call"
        if (r.pc.busyAtDesk) return "busy"
        if (!r.proto2 && r.pc.open != null) return "question"
        talk?.let { drop() }
        hands = true
        muted = false
        ended = ""
        r.store.turn(Store.HANDS_ON, true)
        ConversationService.start(r.app)
        if (r.pc.idle && Requests.own == null && !Questions.waiting) {
            val said = start("hands")
            if (said != "ok") {
                end("")
                return said
            }
        }
        r.touch()
        return "ok"
    }

    /** [why] "" when the user ended it. */
    fun end(why: String) {
        if (!hands) return
        hands = false
        muted = false
        ended = why
        hush?.cancel()
        next?.cancel()
        next = null
        r.store.turn(Store.HANDS_ON, false)
        if (talk?.mode == "hands") drop()
        if (why.isEmpty() && !r.store.readAloud) r.speaker.stop()
        r.feel.play(Cue.ENDED, sound = why.isNotEmpty())
        r.touch()
    }

    fun seen() {
        ended = ""
        r.touch()
    }

    /** Muted, the PC hears nothing: the recording that was open is thrown away and none opens. */
    fun mute(on: Boolean) {
        if (!hands || muted == on) return
        muted = on
        mutedAt = if (on) r.now() else 0
        hush?.cancel()
        if (on) {
            if (talk?.mode == "hands") drop()
            hush = r.scope.launch {
                delay(MUTE_MS)
                end("muted")
            }
        }
        r.touch()
    }

    /** "Talk now": stop reading and listen. */
    fun talkNow(): String {
        stopReading()
        muted = false
        hush?.cancel()
        if (!hands) return begin()
        if (!r.pc.idle || Requests.own != null || Questions.waiting) return "ok"      // it listens once this is over
        next?.cancel()
        next = null
        return start("hands")
    }

    /** Runs whenever anything changed: whether hands-free listens again now. */
    fun tick() {
        if (Build.VERSION.SDK_INT < 31 && (hands || talk != null) && inCall(am.mode)) call()    // nobody tells there
        val go = ready()
        if (!go) {
            next?.cancel()
            next = null
        } else if (next == null) next = r.scope.launch {
            delay(LISTEN_PAUSE_MS)
            next = null
            if (ready()) start("hands").let { if (it != "ok" && it != "busy") end(if (it == "offline") "link" else it) }
        }
        if (want > 0 && r.visible && r.connected) {
            want = 0
            wantJob?.cancel()
            val said = begin()
            if (said != "ok") Mirror.note("talk", said)
        }
    }

    private fun ready() = listenNext(Between(
        on = hands, connected = r.connected, talkOpen = talk != null, replyPending = Requests.own != null, speaking = reading,
        state = r.pc, muted = muted, question = r.pc.open != null && (Questions.waiting || !r.proto2),
    ))

    /** The tile or a shortcut: talk as soon as the app is up and connected. It gives up rather than listen late. */
    fun want(on: Boolean = true) {
        want = if (on) r.now() + WANT_MS else 0
        wantJob?.cancel()
        if (on) wantJob = r.scope.launch {
            delay(WANT_MS)
            if (want > 0) {
                want = 0
                Mirror.note("talk", "offline")
                r.touch()
            }
        }
        r.touch()
    }

    val wanted get() = want > 0

    // --- a question, the link, the app going away, calls and headphones --------------------------------------

    /** A question opened. A recording goes on (its words become a draft); an older PC would take them as the answer. */
    fun question() {
        if (!r.proto2 && talk != null) drop("question")
    }

    fun lost() {
        val t = talk ?: return
        val handsFree = t.mode == "hands"
        if (t.state == "finishing") {
            if (t.text.isNotBlank()) {
                Requests.said(t.id, t.text, if (handsFree) "handsfree" else "voice", t.since)
                Requests.find(t.id)?.let { Requests.put(it.copy(how = "checking")) }
            } else lost = t.id to t.mode
        } else if (!handsFree) Mirror.note("dropped")
        over()
    }


    fun unreachable() = end("link")

    /** The app left the screen: hands-free goes on, a held or locked recording doesn't. */
    fun left() {
        if (talk != null && talk?.mode != "hands") drop("left")
    }


    private fun inCall(mode: Int) = mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION

    private fun call() {
        if (hands) end("call")
        if (talk != null) drop("call")
        if (reading) r.speaker.pause()
        r.touch()
    }

    private fun devices(added: Array<out AudioDeviceInfo>) {
        val now = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).lastOrNull { it.type in HEADSETS }
        headset = now?.productName?.toString().orEmpty().ifBlank { if (now != null) "headphones" else "" }
        if (reading && !hands && added.any { it.type in HEADSETS }) Mirror.note("headset", headset)
        r.touch()
    }

    /** The headphones went: never carry on out loud. */
    private fun noisy() {
        if (!reading) return
        r.speaker.pause()
        unplugged = true
        r.touch()
    }

    // --- reading aloud ------------------------------------------------------------------------------------------

    fun read(id: String, text: String, voice: String = Voices.forState(r.pc.voiceName).name) {
        unplugged = false
        r.speaker.speak(id, text, voice)
        stuck?.cancel()
        stuck = r.scope.launch {                        // Android's voice may never start: don't keep hands-free waiting
            delay(SPEECH_START_MS)
            if (r.speaker.reading.value?.id == id && !r.speaker.speaking.value && reading) r.speaker.stop()
        }
        r.touch()
    }

    fun stopReading() {
        stuck?.cancel()
        unplugged = false
        r.speaker.stop()
        r.touch()
    }

    fun pause() = r.speaker.pause()

    fun resume() {
        unplugged = false
        r.speaker.resume()
        r.touch()
    }

    fun reset() {
        end("")
        over()
        lost = null
        want = 0
        ended = ""
        stopReading()
    }

    private val HEADSETS = setOf(AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_HEARING_AID, 26, 30)     // BLE headset and speaker
    private const val MUTE_MS = 120_000L
    private const val WANT_MS = 8_000L
    private const val SPEECH_START_MS = 8_000L
}
