package app.auren.core

import android.Manifest
import android.app.StatusBarManager
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/** This phone, as far as the app needs to know it: what is allowed, what is installed, and its own screens. */
object Phone {
    private val r get() = Remote
    private var facts = JSONObject()

    fun json() = facts

    /** Battery Saver can turn on while the app is open. */
    fun init() {
        ContextCompat.registerReceiver(r.app, object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = look()
        }, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        look()
    }

    /** Look again: the app came to the front, or something was just asked for. */
    fun look() {
        val app = r.app
        val power = app.getSystemService(PowerManager::class.java)
        facts = Mirror.obj(
            "mic" to has(Manifest.permission.RECORD_AUDIO),
            "camera" to has(Manifest.permission.CAMERA),
            "notify" to NotificationManagerCompat.from(app).areNotificationsEnabled(),
            "asksNotify" to (Build.VERSION.SDK_INT >= 33),
            "battery" to power.isIgnoringBatteryOptimizations(app.packageName),
            "saver" to power.isPowerSaveMode,
            "install" to Updates.canInstall(),
            "tile" to r.store.on(TILE),
            "addsTile" to (Build.VERSION.SDK_INT >= 33),
            "cut" to LinkService.cut,
            "tailscale" to installed(TAILSCALE_APP),
            "netbird" to installed(NETBIRD_APP),
            "id" to app.packageName,
            "model" to Net.deviceName(),
            "android" to Build.VERSION.RELEASE,
        )
        r.touch()
    }

    private fun has(p: String) = ContextCompat.checkSelfPermission(r.app, p) == PackageManager.PERMISSION_GRANTED

    private fun installed(id: String) = runCatching { r.app.packageManager.getPackageInfo(id, 0) }.isSuccess

    fun tile(added: Boolean) {
        r.store.turn(TILE, added)
        look()
    }

    private fun start(i: Intent): String = try {
        val page = r.front
        if (page != null) page.startActivity(i) else r.app.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        "ok"
    } catch (e: ActivityNotFoundException) {
        "noapp"
    } catch (e: SecurityException) {
        "noapp"
    }

    /** Only the web: a link from an inbox item or a reply can't start anything else on this phone. */
    fun browse(url: String): String {
        val u = Uri.parse(url.trim())
        if (u.scheme?.lowercase() !in setOf("http", "https") || u.host.isNullOrEmpty()) return "noapp"
        return start(Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE))
    }

    fun choose(i: Intent): String = start(Intent.createChooser(i, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))

    fun shareText(text: String): String = choose(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text))

    /** [secret]: Android's own preview of what was copied leaves the words out. */
    fun copy(text: String, secret: Boolean = false) {
        val clip = ClipData.newPlainText("Auren", text)
        if (secret && Build.VERSION.SDK_INT >= 33) clip.description.extras = PersistableBundle().apply {
            putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
        }
        runCatching { r.app.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip) }
    }

    /** What was copied, when the user presses Paste. */
    fun paste(): String = runCatching {
        r.app.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(r.app)?.toString()?.trim()?.take(4000)
    }.getOrNull().orEmpty()

    /** One of the VPN apps. */
    fun openApp(id: String): String {
        if (id !in setOf(TAILSCALE_APP, NETBIRD_APP)) return "noapp"
        return start(r.app.packageManager.getLaunchIntentForPackage(id) ?: return "noapp")
    }

    /** One of Android's own pages: app, notifications, battery, install, storage, tts. */
    fun settings(page: String): String {
        val me = Uri.fromParts("package", r.app.packageName, null)
        val i = when (page) {
            "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, r.app.packageName)
            "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            "install" -> Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, me)
            "storage" -> Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)
            "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)
        }
        val said = start(i)
        return if (said == "ok" || page == "app") said else settings("app")
    }

    /** Android 13 and later: ask whether to put the tile in Quick Settings. */
    fun addTile() {
        if (Build.VERSION.SDK_INT < 33) return
        val bar = r.app.getSystemService(StatusBarManager::class.java) ?: return
        bar.requestAddTileService(ComponentName(r.app, TalkTile::class.java), r.app.getString(R.string.tile_label),
            Icon.createWithResource(r.app, R.drawable.ic_tile), ContextCompat.getMainExecutor(r.app)) { said ->
            if (said == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ||
                said == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED) tile(true)
        }
    }

    // --- what the app itself remembers: the look, the page, a draft ---------------------------------------------

    private val notes by lazy { r.app.getSharedPreferences("ui", Context.MODE_PRIVATE) }
    fun note(key: String): String = notes.getString(key, "").orEmpty()
    fun note(key: String, value: String) = notes.edit().apply { if (value.isEmpty()) remove(key) else putString(key, value) }.apply()
    fun notesJson(): JSONObject = JSONObject().apply { for ((k, v) in notes.all) put(k, v ?: "") }

    private const val TILE = "tile"
}
