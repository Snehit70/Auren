package app.auren.core

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps hands-free going with the screen off. Without it, Android stops the app's microphone and network once
 * no screen of it shows. It holds the link like a screen does, a partial wake lock keeps the CPU awake between
 * turns, and its notification says what Auren is at, with Mute and End. It stops with hands-free, for whatever
 * reason that ended.
 *
 * Android allows a microphone service only while the app is on screen, which it is: Hands-free is tapped
 * there, and the tile opens the app first.
 */
class ConversationService : Service() {
    private var holding = false
    private var wake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {                       // its own buttons: started plainly, not as foreground
            END -> Voice.end("")
            MUTE -> Voice.mute(!Voice.muted)
            TALK -> Voice.talkNow()
            else -> {
                hold()
                return START_NOT_STICKY
            }
        }
        if (!holding) stopSelf()
        return START_NOT_STICKY
    }

    private fun hold() {
        // Every startForegroundService needs its startForeground, even when this is already running.
        shown = words()
        val n = notification(this)
        val ok = runCatching {
            if (Build.VERSION.SDK_INT >= 30) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            else startForeground(ID, n)
        }.isSuccess
        if (!ok) return stopSelf()                    // hands-free still runs while the app shows
        if (!holding) {
            holding = true
            running = this
            Remote.acquire()
            wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "auren:handsfree").apply {
                setReferenceCounted(false)
                acquire(MAX_MS)
            }
        }
        if (!Voice.hands) stopSelf()
    }

    override fun onDestroy() {
        wake?.let { if (it.isHeld) it.release() }
        wake = null
        if (running === this) running = null
        if (holding) {
            holding = false
            Remote.release()
        }
        super.onDestroy()
    }

    companion object {
        private const val ID = 7
        private const val END = "app.auren.core.END_HANDSFREE"
        private const val MUTE = "app.auren.core.MUTE_HANDSFREE"
        private const val TALK = "app.auren.core.TALK_NOW"
        private const val MAX_MS = 2 * 60 * 60_000L      // a safety cap on the wake lock; hands-free ends long before
        private var running: ConversationService? = null
        private var shown = ""
        private var since = 0L

        /** Hands-free just went on, with the app on screen and the microphone allowed. */
        fun start(context: Context) {
            since = Remote.now()
            runCatching { context.startForegroundService(Intent(context, ConversationService::class.java)) }
        }

        /** Runs with every change. */
        fun update() {
            val on = running ?: return
            if (!Voice.hands) return on.stopSelf()
            val now = words()
            if (now == shown) return
            shown = now
            runCatching { on.getSystemService(NotificationManager::class.java).notify(ID, notification(on)) }
        }

        /** What hands-free is at, in a word or two: here and on the tile. */
        fun words(): String = when (Voice.phase) {
            "link" -> "Reconnecting"
            "speaking" -> "Reading aloud"
            "muted" -> "Muted"
            "question" -> "Question waiting"
            "working", "finishing", "limit" -> "Thinking"
            else -> "Listening"
        }

        private fun notification(context: Context): Notification {
            Notices.channels()
            fun act(label: String, what: String) = Notices.action(label, PendingIntent.getService(context, 0,
                Intent(context, ConversationService::class.java).setAction(what),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            val b = Notification.Builder(context, Notices.HANDS).setSmallIcon(R.drawable.ic_tile).setContentTitle("Hands-free is on")
                .setContentText(words()).setContentIntent(Door.pending(context, "now", "", 7)).setOngoing(true).setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_CALL).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setWhen(since).setShowWhen(true).setUsesChronometer(true)
            if (Voice.phase == "speaking") b.addAction(act("Talk now", TALK))
            else b.addAction(act(if (Voice.muted) "Unmute" else "Mute", MUTE))
            return b.addAction(act("End", END)).build()
        }
    }
}
