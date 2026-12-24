package app.auren.core

import android.app.Activity
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Bundle
import org.json.JSONObject

/**
 * The way in from the tile, the notifications and the shortcuts: it says where to go, opens Auren and is gone.
 * Not exported, so no other app can open it to turn the microphone on: they reach it through this app's own
 * PendingIntents and shortcuts.
 */
class DoorActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val to = intent?.getStringExtra(TO).orEmpty()
        if (Remote.ready && to.isNotEmpty()) Door.go(to, intent.getStringExtra(ID).orEmpty())
        packageManager.getLaunchIntentForPackage(packageName)?.let {
            startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        }
        finish()
    }

    companion object {
        const val TO = "to"
        const val ID = "id"
    }
}

object Door {
    private class Goal(val to: String, val id: String, val n: Long)

    private var goal: Goal? = null
    private var count = 0L

    /** Where the app should be: talk, type, inbox, now, ask, pair. It says so with [went] once it is there. */
    fun json(): JSONObject? = goal?.let { Mirror.obj("to" to it.to, "id" to it.id, "n" to it.n) }

    fun go(to: String, id: String = "") {
        if (to == "talk" && Remote.paired != null && Voice.allowed) Voice.want()
        goal = Goal(to, id, ++count)
        Remote.touch()
    }

    fun went(n: Long) {
        if (goal?.n == n) goal = null
        Remote.touch()
    }

    fun intent(context: Context, to: String, id: String = "") = Intent(context, DoorActivity::class.java)
        .setAction("app.auren.core.$to").putExtra(DoorActivity.TO, to).putExtra(DoorActivity.ID, id)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)

    /** One for each [to] and [code], so a notification can't take over another's. */
    fun pending(context: Context, to: String, id: String = "", code: Int = 0): PendingIntent = PendingIntent.getActivity(
        context, code, intent(context, to, id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Talk, Type and Inbox under a long press of the app's icon. */
    fun shortcuts(app: Context) = runCatching {
        val m = app.getSystemService(ShortcutManager::class.java)
        fun one(to: String, label: Int, icon: Int) = ShortcutInfo.Builder(app, to).setShortLabel(app.getString(label))
            .setIcon(Icon.createWithResource(app, icon)).setIntent(intent(app, to))
            .setActivity(app.packageManager.getLaunchIntentForPackage(app.packageName)?.component ?: ComponentName(app, DoorActivity::class.java))
            .build()
        m.dynamicShortcuts = listOf(
            one("talk", R.string.shortcut_talk, R.drawable.ic_shortcut_talk),
            one("type", R.string.shortcut_type, R.drawable.ic_shortcut_type),
            one("inbox", R.string.shortcut_inbox, R.drawable.ic_shortcut_inbox),
        )
    }
}
