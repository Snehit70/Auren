package app.auren.core

import android.annotation.SuppressLint
import android.content.ComponentName
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** The Quick Settings tile: a tap opens Auren hands-free, and a tap while that runs ends it. */
class TalkTile : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        listening = this
        draw(face())
    }

    override fun onStopListening() {
        if (listening === this) listening = null
        super.onStopListening()
    }

    override fun onTileAdded() = Phone.tile(true)
    override fun onTileRemoved() = Phone.tile(false)

    private fun draw(f: Face) {
        val t = qsTile ?: return
        t.state = if (f.on) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        t.label = getString(R.string.tile_label)
        t.subtitle = f.text
        t.contentDescription = "Auren, ${f.text}"
        runCatching { t.updateTile() }
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    override fun onClick() {
        super.onClick()
        when {
            Voice.hands -> return Voice.end("")
            Voice.wanted -> return Voice.want(false)
        }
        val to = when {
            Remote.paired == null -> "pair"
            else -> "talk"                              // without the microphone too: the app asks for it there
        }
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(Door.pending(this, to, "", 5))
        else @Suppress("DEPRECATION") startActivityAndCollapse(Door.intent(this, to))
    }

    private data class Face(val on: Boolean, val text: String)

    companion object {
        private var listening: TalkTile? = null
        private var shown: Face? = null

        private fun face() = when {
            Remote.paired == null -> Face(false, "Not paired")
            Voice.hands -> Face(true, ConversationService.words())
            Voice.wanted -> Face(true, "Connecting")
            !Voice.allowed -> Face(false, "Needs microphone")
            else -> Face(false, "Tap to talk")
        }

        /** Runs with every change; Android hears of it only when the tile would look different. */
        fun refresh() {
            val now = face()
            if (now == shown) return
            shown = now
            listening?.draw(now) ?: runCatching {
                requestListeningState(Remote.app, ComponentName(Remote.app, TalkTile::class.java))
            }
        }
    }
}
