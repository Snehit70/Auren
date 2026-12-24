package app.auren.core

import android.app.Activity
import android.os.Build
import android.view.InputDevice
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.Window
import org.json.JSONObject

/** What every page of the app gets from its window: no picture of it in the app switcher, and a real keyboard's keys. */
object Pages {
    /** The request field has the cursor. */
    var typing = false

    fun opened(a: Activity) {
        if (Build.VERSION.SDK_INT >= 33) a.setRecentsScreenshotEnabled(false)
        val under = a.window.callback ?: return
        a.window.callback = Keys(under)
    }

    /**
     * Enter sends and Esc goes back. A line break is Shift+Enter, which goes on to the field as it is, and so does
     * everything an on-screen keyboard types.
     */
    private class Keys(private val under: Window.Callback) : Window.Callback by under {
        private var held = 0                            // the key whose release belongs to a press taken here

        override fun dispatchKeyEvent(e: KeyEvent): Boolean {
            val name = name(e)
            if (e.action == KeyEvent.ACTION_DOWN && name != null) {
                held = e.keyCode
                if (e.repeatCount == 0) Mirror.event("key", JSONObject().put("key", name))
                return true
            }
            if (e.action == KeyEvent.ACTION_UP && e.keyCode == held) {
                held = 0
                return true
            }
            return under.dispatchKeyEvent(e)
        }

        override fun onPointerCaptureChanged(hasCapture: Boolean) = under.onPointerCaptureChanged(hasCapture)
        override fun onProvideKeyboardShortcuts(data: MutableList<android.view.KeyboardShortcutGroup>?, menu: android.view.Menu?, deviceId: Int) =
            under.onProvideKeyboardShortcuts(data, menu, deviceId)
    }

    private fun name(e: KeyEvent): String? {
        val real = e.deviceId != KeyCharacterMap.VIRTUAL_KEYBOARD && e.flags and KeyEvent.FLAG_SOFT_KEYBOARD == 0 &&
            e.device?.let { it.sources and InputDevice.SOURCE_KEYBOARD == InputDevice.SOURCE_KEYBOARD } == true
        return when {
            !real -> null
            e.keyCode == KeyEvent.KEYCODE_ENTER && e.hasNoModifiers() && typing -> "enter"
            e.keyCode == KeyEvent.KEYCODE_ESCAPE -> "esc"
            else -> null
        }
    }
}
