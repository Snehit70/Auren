package app.auren.core

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import java.util.concurrent.Executors

/** Starts the engine with the process, so the tile, a notification and the services work before any page does. */
class Boot : ContentProvider() {
    override fun onCreate(): Boolean {
        val app = context?.applicationContext as? Application ?: return true
        Updates.init(app)
        Remote.init(app)
        Executors.newSingleThreadExecutor().apply {
            execute { Door.shortcuts(app) }
            shutdown()
        }
        return true
    }

    override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?) = null
    override fun getType(uri: Uri) = null
    override fun insert(uri: Uri, v: ContentValues?) = null
    override fun delete(uri: Uri, s: String?, a: Array<out String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?) = 0
}
