package app.auren.core

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray

/**
 * Keeps the link to the PC with the app closed, while there is something to wait for: a request under way, a
 * question that's open, or always when the user turned on "Stay connected". It says so in a notification, as
 * Android wants, and ends a minute after the last of it is over.
 *
 * Android lets an app start this only while it's on screen or just left it, so it starts at that moment.
 */
class LinkService : Service() {
    private var holding = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            OFF -> {
                Remote.store.turn(Store.STAY, false)
                until = 0
                Remote.touch()
                if (!holding) stopSelf()
                return START_NOT_STICKY
            }
            STOP -> {
                Requests.own?.let { Requests.stop(it.id) }
                if (!holding) stopSelf()
                return START_NOT_STICKY
            }
        }
        val n = notification(this)
        shown = words()
        val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0
        val ok = runCatching { if (type != 0) startForeground(ID, n, type) else startForeground(ID, n) }.isSuccess
        if (!ok) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!holding) {
            holding = true
            running = this
            Remote.store.turn(Store.HOLDING, true)
            Remote.acquire()
        }
        if (!needed()) stopSelf()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (running === this) running = null
        if (holding) {
            holding = false
            Remote.store.turn(Store.HOLDING, false)
            Remote.release()
        }
        super.onDestroy()
    }

    companion object {
        private const val ID = 8
        private const val OFF = "app.auren.core.DISCONNECT"
        private const val STOP = "app.auren.core.STOP"
        private const val AFTER_MS = 60_000L
        private val r get() = Remote
        private var running: LinkService? = null
        private var shown: Triple<String, String, String>? = null
        private var until = 0L
        private var later: Job? = null
        /** Android stopped the app while it held the link: the user missed whatever came since. */
        var cut = false
            private set

        fun checkCut() {
            if (!r.store.on(Store.HOLDING)) return
            r.store.turn(Store.HOLDING, false)
            cut = r.paired != null
        }

        fun cutSeen() {
            cut = false
            Phone.look()
        }

        private fun needed() = r.paired != null && r.link.kind != "revoked" && !r.visible && !Voice.hands &&
            (r.store.on(Store.STAY) || Requests.own != null || waits() || r.now() < until)

        /** A message that goes out by itself once the PC is back or free. */
        private fun waits() = Questions.open != null || Requests.book.last { it.how == "waiting" } != null

        /** A request is over: stay a minute, for the question or the file that may follow it. */
        fun ended() {
            until = r.now() + AFTER_MS
            later?.cancel()
            later = r.scope.launch {
                delay(AFTER_MS + 200)
                sync()
            }
        }

        fun sync() {
            val on = running
            if (needed() == (on != null)) return
            if (on != null) on.stopSelf()
            // Refused once the app has been gone a while: the link then ends with it, as Android wants.
            else runCatching { r.app.startForegroundService(Intent(r.app, LinkService::class.java)) }
        }

        /** Runs with every change: stop when it isn't needed any more, or say what it's at now. */
        fun update() {
            val on = running ?: return
            if (!needed()) return on.stopSelf()
            val now = words()
            if (now == shown) return
            shown = now
            runCatching { on.getSystemService(android.app.NotificationManager::class.java).notify(ID, notification(on)) }
        }

        /** Title, text and the button. */
        private fun words(): Triple<String, String, String> {
            val pc = r.paired?.name ?: "your PC"
            val own = Requests.own
            return when {
                Questions.open != null -> Triple("Waiting for your answer", pc, "")
                own != null && !r.connected -> Triple("Reconnecting to $pc", "Your request may still be running there.", "")
                own != null -> Triple("Working on $pc", step(), if (own.how == "stopping") "" else STOP)
                r.store.on(Store.STAY) -> Triple(if (r.connected) "Connected to $pc for alerts" else "Can't reach $pc", "", OFF)
                else -> Triple(if (r.connected) "Connected to $pc" else "Can't reach $pc", "", "")
            }
        }

        /** What it's doing right now, in the PC's words. */
        private fun step(): String {
            val a = runCatching { JSONArray(r.pc.steps) }.getOrNull()
            val now = a?.optJSONObject(a.length() - 1)?.takeIf { it.optString("how") == "running" }?.optString("doing").orEmpty()
            return now.ifEmpty { if (r.pc.steps.isEmpty()) r.pc.detail else "" }.ifEmpty { "Thinking" }
        }

        private fun notification(context: Context): Notification {
            Notices.channels()
            val (title, text, act) = words()
            val b = Notification.Builder(context, Notices.LINK).setSmallIcon(R.drawable.ic_tile).setContentTitle(title)
                .setContentText(text).setContentIntent(Door.pending(context, "now", "", 8)).setOngoing(true).setOnlyAlertOnce(true)
                .setShowWhen(false).setCategory(if (act == STOP) Notification.CATEGORY_PROGRESS else Notification.CATEGORY_SERVICE)
            if (!r.store.on(Store.LOCK_TEXT)) b.setVisibility(Notification.VISIBILITY_PRIVATE)
            if (act.isNotEmpty()) b.addAction(Notices.action(if (act == STOP) "Stop" else "Disconnect",
                PendingIntent.getService(context, 0, Intent(context, LinkService::class.java).setAction(act),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)))
            return b.build()
        }
    }
}
