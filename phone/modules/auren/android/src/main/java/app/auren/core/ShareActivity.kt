package app.auren.core

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

/** Android's share sheet opens this over the other app: one page of the app that only sends what was shared. */
class ShareActivity : ReactActivity() {
    override fun getMainComponentName(): String = "AurenShare"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

    override fun onCreate(savedInstanceState: Bundle?) {
        if (savedInstanceState == null) Sharing.open(intent)
        super.onCreate(null)                      // React draws the page again; a saved view tree would only be in its way
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        Sharing.open(intent)
    }

    override fun onDestroy() {
        if (isFinishing) Sharing.close()
        super.onDestroy()
    }
}
