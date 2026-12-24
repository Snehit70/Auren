package app.auren.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

/**
 * What the app sees of the engine: one JSON object, sent again only where it changed, and the request lines
 * that changed. Everything is worked out here, so the app draws it and decides nothing twice.
 */
object Mirror {
    /** Set by the module while the app is loaded: an event's name and its JSON. */
    @Volatile var onEvent: ((String, String) -> Unit)? = null
    /** The whole picture as last sent, for the app's first frame. Any thread. */
    @Volatile var whole = "{}"
        private set
    private var last = HashMap<String, String>()
    private var pending = false

    /** Something changed. All the changes of one moment go out together. */
    fun touch() {
        if (pending || !Remote.ready) return
        pending = true
        Remote.scope.launch(Dispatchers.Main) {
            pending = false
            flush()
        }
    }

    fun event(name: String, o: JSONObject) {
        onEvent?.invoke(name, o.toString())
    }

    /** A thing to say once, near where it happened: the app has the words for each [kind]. */
    fun note(kind: String, text: String = "") = event("note", JSONObject().put("kind", kind).put("text", text))

    private fun flush() {
        Voice.tick()
        Requests.pump()
        val parts = parts()
        val changed = JSONObject()
        for ((k, v) in parts) {
            val text = v.toString()
            if (last[k] != text) {
                last[k] = text
                changed.put(k, v)
            }
        }
        if (changed.length() > 0) {
            whole = JSONObject().apply { for ((k, v) in parts) put(k, v) }.toString()
            event("change", changed)
        }
        Requests.changes()?.let { event("lines", it) }
        Requests.book.flush()?.let { save -> Remote.scope.launch(Remote.writer) { runCatching(save) } }
        Notices.sync()
        ConversationService.update()
        LinkService.update()
        TalkTile.refresh()
    }

    private fun parts(): Map<String, Any> {
        val r = Remote
        val s = r.pc
        val p = r.paired
        val out = LinkedHashMap<String, Any>()
        out["paired"] = if (p == null) JSONObject.NULL else obj("name" to p.name, "device" to p.deviceId, "fp" to p.fp,
            "hosts" to JSONArray(p.hosts), "port" to p.port, "last" to p.last.orEmpty())
        out["link"] = r.link.let {
            obj("kind" to it.kind, "via" to it.via, "host" to it.host, "trying" to it.trying, "lostAt" to it.lostAt,
                "cert" to it.cert, "restarted" to it.restarted, "proto" to s.proto, "phones" to it.phones)
        }
        out["pc"] = obj("state" to s.state, "detail" to s.detail, "since" to phoneTime(s.since), "origin" to s.origin.orEmpty(),
            "request" to s.request, "mine" to mine(s), "transcript" to s.transcript, "reply" to s.reply, "tool" to s.tool,
            "silent" to s.silent, "remind" to s.remind, "steps" to steps(s.steps), "brain" to s.brain, "mode" to s.mode,
            "effort" to s.effort, "codexEffort" to s.codexEffort, "codexModel" to codexName(s.codexModel), "safety" to s.safety,
            "voice" to s.voice, "voiceName" to Voices.forState(s.voiceName).name, "mascot" to s.mascot, "version" to s.version,
            "proto" to s.proto, "idle" to (r.connected && s.idle))
        out["own"] = Requests.own?.id.orEmpty()
        out["stopping"] = Requests.stopping?.let { obj("id" to it.first, "at" to it.second) } ?: JSONObject.NULL
        out["fresh"] = Requests.fresh
        out["ask"] = Questions.json() ?: JSONObject.NULL
        out["talk"] = Voice.talk?.let {
            obj("id" to it.id, "mode" to it.mode, "state" to it.state, "text" to it.text, "since" to it.since)
        } ?: JSONObject.NULL
        out["hands"] = obj("on" to Voice.hands, "phase" to Voice.phase, "muted" to Voice.muted, "mutedAt" to Voice.mutedAt,
            "ended" to Voice.ended, "sound" to Voice.headset)
        out["voice"] = voice()
        out["pending"] = JSONObject(r.pending as Map<*, *>)
        out["refused"] = JSONObject(r.refusals as Map<*, *>)
        out["prefs"] = JSONObject().apply {
            for (name in Store.PREFS) put(name, r.store.on(name))
            put("readAloud", r.store.readAloud)
            put("history", r.store.history)
        }
        out["system"] = Phone.json()
        out["inbox"] = Inbox.json()
        out["files"] = Inbox.files()
        out["pairing"] = Pairer.json() ?: JSONObject.NULL
        out["update"] = update()
        out["share"] = Sharing.json() ?: JSONObject.NULL
        out["go"] = Door.json() ?: JSONObject.NULL
        return out
    }

    private fun voice(): JSONObject {
        val sp = Remote.speaker
        val st = sp.status.value
        val o = when (st) {
            is VoiceStatus.Unsupported -> obj("status" to "unsupported", "why" to st.why)
            is VoiceStatus.Missing -> obj("status" to "missing")
            is VoiceStatus.Downloading -> obj("status" to "downloading", "done" to mb(st.done), "total" to mb(st.total))
            is VoiceStatus.Loading -> obj("status" to "loading")
            is VoiceStatus.Ready -> obj("status" to "ready")
            is VoiceStatus.Failed -> obj("status" to "failed", "why" to st.why)
        }
        o.put("silent", sp.silent.value).put("unplugged", Voice.unplugged)
        sp.reading.value?.let {
            o.put("reading", obj("id" to it.id, "from" to it.from, "to" to it.to, "paused" to it.paused))
        }
        return o
    }

    private fun update(): JSONObject {
        val st = Updates.status.value
        val o = when (st) {
            is UpdateStatus.Unknown -> obj("status" to "unknown")
            is UpdateStatus.Checking -> obj("status" to "checking")
            is UpdateStatus.Current -> obj("status" to "current")
            is UpdateStatus.Available -> obj("status" to "available", "release" to release(st.release))
            is UpdateStatus.Downloading -> obj("status" to "downloading", "release" to release(st.release), "done" to mb(st.done))
            is UpdateStatus.Installing -> obj("status" to "installing", "release" to release(st.release))
            is UpdateStatus.Failed -> obj("status" to "failed", "why" to st.why, "release" to (st.release?.let(::release) ?: JSONObject.NULL))
        }
        return o.put("version", Updates.version).put("here", Updates.here).put("page", Updates.PAGE)
    }

    private fun release(r: Release) = obj("version" to r.version, "size" to mb(r.size), "page" to r.page)

    /** Whole megabytes to one decimal: a download's bar needn't move for every packet. */
    private fun mb(bytes: Long) = (bytes / 100_000.0).roundToInt() / 10.0

    /** The state worth having at the next start, before the PC says hello. No words and no question in it. */
    fun keep(s: AurenState): String = JSONObject().put("state", "idle").put("safety", s.safety).put("voice", s.voice)
        .put("voiceName", s.voiceName).put("brain", s.brain).put("mode", s.mode).put("effort", s.effort)
        .put("codexEffort", s.codexEffort).put("codexModel", s.codexModel).put("proto", s.proto).put("run", s.run)
        .put("mascot", JSONObject().put("name", s.mascot).put("version", s.version)).toString()

    /** One of the PC's times (seconds) on this phone's clock (ms). The PC may be minutes off. */
    fun phoneTime(at: Double): Long = if (at <= 0) 0 else ((at - (Remote.skew ?: 0.0)) * 1000).toLong()

    fun steps(text: String): JSONArray {
        if (text.isEmpty()) return JSONArray()
        val a = runCatching { JSONArray(text) }.getOrElse { return JSONArray() }
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { it.put("at", phoneTime(it.optDouble("at", 0.0))) }
        return a
    }

    /** Whether the turn the PC is at came from this phone; an older PC only says it came from a phone. */
    fun mine(s: AurenState): Boolean = s.origin == "phone" && when {
        s.device.isNotEmpty() -> s.device == Remote.me
        else -> Requests.own != null || Voice.talk != null
    }

    fun obj(vararg pairs: Pair<String, Any>): JSONObject = JSONObject().apply { for ((k, v) in pairs) put(k, v) }
}
