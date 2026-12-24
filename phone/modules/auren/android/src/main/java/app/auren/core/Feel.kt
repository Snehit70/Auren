package app.auren.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/** What the hand and the ear are told. Vibration and sounds each have a switch in Settings. */
enum class Cue { LISTENING, LOCK, CANCEL_ARMED, SENT, QUESTION, ANSWERED, ERROR, ENDED }

/** Short vibrations and soft tones for the moments worth feeling. Each stands alone: nothing depends on one. */
class Feel(app: Context, private val store: Store) {
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        app.getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
        @Suppress("DEPRECATION") app.getSystemService(Vibrator::class.java)
    }?.takeIf { it.hasVibrator() }
    private val player = Executors.newSingleThreadExecutor { Thread(it, "auren-cue") }

    /** [sound]: play the tone even with sounds off: hands-free tells by ear when it is the user's turn. */
    fun play(cue: Cue, sound: Boolean = false) {
        if (store.on(Store.VIBRATION)) runCatching { vibrator?.vibrate(effect(cue)) }
        if (sound || store.on(Store.SOUNDS)) tones(cue)?.let { notes -> player.execute { runCatching { sing(notes) } } }
    }

    private fun effect(cue: Cue): VibrationEffect = when (cue) {
        Cue.LISTENING, Cue.SENT -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
        Cue.LOCK, Cue.ANSWERED -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
        Cue.CANCEL_ARMED -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
        Cue.QUESTION -> VibrationEffect.createWaveform(longArrayOf(0, 60, 120, 60), intArrayOf(0, 150, 0, 150), -1)
        Cue.ERROR -> VibrationEffect.createWaveform(longArrayOf(0, 25, 70, 25, 70, 25), intArrayOf(0, 200, 0, 200, 0, 200), -1)
        Cue.ENDED -> VibrationEffect.createOneShot(180, 70)
    }

    private fun tones(cue: Cue): List<Double>? = when (cue) {
        Cue.LISTENING -> listOf(587.3, 880.0)
        Cue.SENT -> listOf(880.0)
        Cue.QUESTION -> listOf(659.3, 659.3)
        Cue.ERROR -> listOf(220.0)
        Cue.ENDED -> listOf(880.0, 587.3)
        else -> null
    }

    /** A few short notes with a soft start and a fading end. */
    private fun sing(notes: List<Double>) {
        val each = RATE / 11
        val pcm = ShortArray(each * notes.size)
        notes.forEachIndexed { k, hz ->
            for (i in 0 until each) {
                val t = i.toDouble() / RATE
                val shape = minOf(1.0, t / 0.006) * exp(-t * 26)
                pcm[k * each + i] = (sin(2 * PI * hz * t) * shape * 6_500).toInt().toShort()
            }
        }
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.size * 2).build()
        try {
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep(1000L * pcm.size / RATE + 60)
        } finally {
            track.release()
        }
    }

    private companion object {
        const val RATE = 44_100
    }
}
