package app.auren.core

import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Every request of this phone, from the moment it's typed to how it ended. The rule behind all of it: a
 * request is sent once. What didn't arrive waits for the user, and what may have run is never repeated
 * without them.
 */
object Requests {
    lateinit var book: Book
        private set
    private val held = LinkedHashSet<String>()       // typed while the link was being made: sent at the hello
    private val arrived = HashSet<String>()          // the PC said it has these
    private var timer: Job? = null
    private var desk: String? = null                 // the line of what the desk is running
    /** The request that was asked to stop, and when. */
    var stopping: Pair<String, Long>? = null
        private set
    /** "Start fresh": "" for nothing, waiting (for the PC to finish), sending, offline or failed. */
    var fresh = ""
        private set
    private var freshId = ""

    private val put = LinkedHashSet<String>()        // what the app doesn't know yet
    private val gone = LinkedHashSet<String>()
    private var all = false

    private val r get() = Remote

    /** This phone's own request the PC is at, or that is on its way there. */
    val own: Entry? get() = book.last { it.under && it.source != "desk" }

    fun load() {
        book = Book(File(r.app.filesDir, "requests.jsonl"))
        book.keep = r.store.history != 0
        if (book.keep) book.load()
        // The app was closed while these were on their way: the PC knows what became of them.
        for (e in book.all) when {
            e.source == "desk" && e.under -> book.put(e.copy(how = "ended"))
            e.under -> book.put(e.copy(how = "checking"))
        }
        prune()
    }

    private fun prune() {
        val days = r.store.history
        if (days <= 0) return
        val old = r.now() - days * 24L * 3600 * 1000
        for (id in book.clear { it.at < old && !it.open }) gone += id
    }

    fun history(days: Int) {
        r.store.history = days
        book.keep = days != 0
        if (days == 0) clearHistory() else prune()
        r.touch()
    }

    // --- lines ----------------------------------------------------------------------------------------

    fun put(e: Entry) {
        if (book[e.id] == e) return
        book.put(e)
        put += e.id
        gone -= e.id
        r.touch()
    }

    fun drop(id: String) {
        book.drop(id)
        put -= id
        gone += id
        r.touch()
    }

    /** The line of the request [id], or the one its answered question carried on in. */
    fun find(id: String): Entry? = if (id.isEmpty()) null else book[id] ?: book.last { it.answers == id }

    /** The PC's id for the turn [e] is in now: after a Yes it's the answer's. */
    private fun turn(e: Entry) = e.answers.ifEmpty { e.id }

    fun page(before: String?, n: Int): JSONArray = JSONArray(book.page(before, n).map(::json))

    private fun json(e: Entry): JSONObject = e.toJson().apply {
        if (has("steps")) put("steps", Mirror.steps(e.steps))
    }

    /** The lines that changed since the last call. */
    fun changes(): JSONObject? {
        if (!all && put.isEmpty() && gone.isEmpty()) return null
        val o = JSONObject().put("put", JSONArray(put.mapNotNull { book[it] }.map(::json))).put("gone", JSONArray(gone))
        if (all) o.put("all", true)
        put.clear()
        gone.clear()
        all = false
        return o
    }

    fun clearHistory() {
        gone += book.clear { !it.open }
        r.touch()
    }

    /** An inbox item came from the request [id]. */
    fun file(id: String, item: Long) {
        val e = find(id) ?: return
        if (item !in e.files) put(e.copy(files = e.files + item))
    }

    // --- sending ----------------------------------------------------------------------------------------

    private fun no(why: String) = JSONObject().put("held", why)

    /**
     * Send [text]. The answer is `{id}`, or `{held}` with why it stays in the field: "empty", "long", "bare" (only
     * a yes or a no, while a question is open: that isn't the button), "question" (an older PC would take any
     * message as the answer) or "mine" (this phone's last request is still running).
     */
    fun ask(text: String, source: String = "typed", id: String = r.newId()): JSONObject {
        val t = text.trim()
        if (t.isEmpty()) return no("empty")
        if (t.length > LIMIT) return no("long")
        if (r.paired == null) return no("unpaired")
        if (r.pc.open != null) {
            if (bareAnswer(t)) return no("bare")
            if (r.connected && !r.proto2) return no("question")
        }
        if (r.connected && (own != null || Voice.talk != null)) return no("mine")
        val e = Entry(id, t, r.now(), source, run = r.pc.run)
        when {
            r.connected -> send(e)
            r.link.kind == "connecting" -> {
                held += id
                put(e)
            }
            else -> put(e.copy(how = "away"))
        }
        r.speaker.stop()
        return JSONObject().put("id", id)
    }

    private fun send(e: Entry) {
        put(e.copy(how = "sending", why = "", run = r.pc.run))
        if (!r.send(Outgoing.ask(e.id, e.text))) put(e.copy(how = "away"))
    }

    /** What the user picked on a line: wait, now, delete or check. */
    fun act(id: String, what: String): JSONObject {
        val e = book[id] ?: return no("gone")
        when (what) {
            "wait" -> if (e.how in UNSENT) put(e.copy(how = "waiting", at = r.now()))
            "now" -> {
                val said = ask(e.text)
                if (said.has("id") && e.how in UNSENT) drop(e.id)       // it never arrived: the new one replaces it
                return said
            }
            "delete" -> if (!e.under) drop(id)
            "check" -> r.send(Outgoing.status(listOf(turn(e))))
        }
        r.touch()
        return JSONObject().put("id", id)
    }

    /** The oldest message that waits for the PC goes out once the PC is free; after two minutes it asks first. */
    fun pump() {
        val now = r.now()
        val waiting = book.all.filter { it.how == "waiting" }
        for (e in waiting) if (now - e.at >= WAIT_MS) put(e.copy(how = "still"))
        timer?.cancel()
        waiting.map { it.at + WAIT_MS - now }.filter { it > 0 }.minOrNull()?.let {
            timer = r.scope.launch {
                delay(it + 50)
                r.touch()
            }
        }
        if (!r.connected || !r.pc.idle || own != null || Voice.talk != null) return
        if (fresh == "waiting") {
            freshId = r.newId()
            fresh = if (r.send(Outgoing.forget(freshId))) "sending" else "offline"
            r.touch()
            return
        }
        if (r.pc.open != null && !r.proto2) return
        book.all.firstOrNull { it.how == "waiting" }?.let(::send)
    }

    // --- stopping --------------------------------------------------------------------------------------

    /** Stop this phone's request [id], or what runs at the "desk". Asked once; [act] "check" asks how it went. */
    fun stop(id: String) {
        if (id == "desk") {
            r.send(if (r.proto2) Outgoing.cancel(owner = "desk") else Outgoing.cancel())
            return
        }
        val e = find(id) ?: return
        if (e.how != "sent" && e.how != "sending") return
        if (!r.send(if (r.proto2) Outgoing.cancel(request = turn(e)) else Outgoing.cancel())) return
        stopping = e.id to r.now()
        put(e.copy(how = "stopping"))
    }

    /** The PC had nothing to stop: it ended a moment before. */
    private fun notRunning() {
        val ids = book.all.filter { it.how == "stopping" }.map(::turn)
        if (ids.isNotEmpty() && r.proto2) r.send(Outgoing.status(ids))
    }

    // --- what the PC says --------------------------------------------------------------------------------

    fun ack(m: Incoming.Ack) {
        if (m.id.isEmpty()) {
            if (m.status == "not running") notRunning()
            return
        }
        val e = find(m.id) ?: return
        when {
            m.ok || m.duplicate || m.status == "in progress" -> {
                arrived += e.id
                if (e.how == "sending" || e.how == "checking") {
                    put(e.copy(how = "sent", run = r.pc.run))
                    r.feel.play(Cue.SENT)
                }
            }
            m.busy -> if (e.how != "busy") put(e.copy(how = "busy", began = false))
            else -> put(e.copy(how = "notsent", why = m.status.removePrefix("error: "), began = false, endAt = r.now()))
        }
    }

    /** The PC is at something else: [owner] is desk or phone. */
    fun busy(id: String, owner: String) {
        val e = find(id) ?: return
        if (e.under) put(e.copy(how = "busy", why = owner, began = false))
    }

    fun refused(id: String, error: String): Boolean {
        val e = find(id) ?: return false
        if (e.how != "sending") return false
        put(e.copy(how = "notsent", why = error, began = false, endAt = r.now()))
        return true
    }

    /** The words of a recording are known: from here on it's a request like a typed one. */
    fun said(id: String, text: String, source: String, at: Long) {
        arrived += id
        val e = book[id]
        if (e == null) put(Entry(id, text, at, source, how = "sent", run = r.pc.run))
        else if (e.text.isEmpty()) put(e.copy(text = text))
    }

    /** The share sheet had the PC take [text] as a question: it's a request like any other from here on. */
    fun shared(id: String, text: String) {
        arrived += id
        if (book[id] == null) put(Entry(id, text, r.now(), "share", how = "sent", run = r.pc.run))
    }

    fun reply(m: Incoming.Reply) {
        val e = find(m.id) ?: Entry(m.id, if (r.pc.request == m.id || !r.proto2) r.pc.transcript else "", r.now(),
            Voice.sourceOf(m.id), how = "sent", run = r.pc.run)
        if (e.replyAt > 0 && e.reply == m.text) return
        val stepped = if (r.proto2) e.steps else endStep(e.steps)
        put(e.copy(
            reply = m.text, replyAt = r.now(), how = if (r.proto2) e.how else "replied", endAt = if (r.proto2) e.endAt else r.now(),
            model = if (r.pc.mode == "auto" && r.pc.brain == "codex") "codex" else e.model, steps = stepped,
        ))
        if (!r.proto2) over(e.id)
        // One the PC kept while the phone was away is for reading: nobody expects a voice minutes later.
        val age = r.skew?.let { r.now() / 1000.0 + it - m.at } ?: 0.0
        if ((Voice.hands || (r.store.readAloud && r.visible)) && age < FRESH_S && m.text.isNotBlank()) Voice.read(e.id, m.text)
    }

    /** How the request [id] ended. */
    fun finished(id: String, fate: Fate) {
        if (fate.how == "draft") {
            Voice.finished(id, fate)
            if (fate.text.isNotBlank()) Mirror.event("draft", JSONObject().put("id", id).put("text", fate.text))
            return
        }
        val e = find(id)
        if (e != null && (e.under || e.how in LATE)) {
            put(Outcomes.finish(e, fate).copy(endAt = r.now()))
            over(e.id)
        }
        Voice.finished(id, fate)
        Questions.attach()
    }

    fun status(m: Incoming.Status) {
        for ((id, fate) in m.requests) {
            Voice.fate(id, fate)
            Questions.fate(id, fate)
            val e = find(id) ?: continue
            if (!e.under) continue
            val now = Outcomes.settle(e, fate, m.run)
            put(if (now.under) now else now.copy(endAt = r.now()))
            if (!now.under) over(e.id)
        }
        Questions.attach()
    }

    /** An older PC: the turn ended without a reply. Protocol 2 says how right after, so there it says nothing new. */
    fun ended(id: String) {
        if (r.proto2) return
        Voice.finished(id, Fate("unknown", null, "", ""))
        val e = find(id) ?: return
        if (!e.under) return
        put(e.copy(how = if (e.how == "stopping") "stopped" else "ended", endAt = r.now(), steps = endStep(e.steps)))
        over(e.id)
    }

    /** An older PC has no reply for it any more. */
    fun gone(id: String) {
        val e = find(id) ?: return
        if (e.under) put(e.copy(how = if (e.id in arrived) "lost" else "unsure", endAt = r.now()))
    }

    private fun over(id: String) {
        arrived -= id
        if (stopping?.first == id) stopping = null
        LinkService.ended()
        val e = book[id]
        if (e?.how == "failed" && (r.visible || Voice.hands)) r.feel.play(Cue.ERROR)
        Notices.replied(e)
    }

    fun state(before: AurenState, s: AurenState) {
        desk(before, s)
        if (!r.proto2) own?.let { e ->
            if (s.origin == "phone" && s.state == "working" && s.detail.isNotBlank() && s.detail != before.detail)
                put(e.copy(steps = oldStep(e.steps, s.detail)))
        }
    }

    /** What the desk asks while this phone is connected gets a line too, marked as the desk's. */
    private fun desk(before: AurenState, s: AurenState) {
        val e = desk?.let { book[it] }
        if (!s.busyAtDesk) {
            if (e != null && e.under) {
                val how = when {
                    s.state == "error" -> "failed"
                    s.open != null -> "asked"
                    else -> "ended"
                }
                put(e.copy(how = if (s.reply.isNotBlank() && how == "ended") "done" else how, endAt = r.now(),
                    reply = s.reply.ifBlank { e.reply }, replyAt = r.now(), why = if (how == "failed") s.detail else ""))
            }
            desk = null
            return
        }
        if (!before.busyAtDesk) desk = null
        if (s.transcript.isNotBlank() && s.state != "listening" && s.transcript != e?.text) {
            if (e != null) put(e.copy(how = "ended", endAt = r.now()))
            val id = "desk-" + r.newId()
            desk = id
            put(Entry(id, s.transcript, r.now(), "desk", how = "sent", run = s.run))
        }
        desk?.let { book[it] }?.let { d ->
            if (s.reply.isNotBlank() && s.reply != d.reply) put(d.copy(reply = s.reply, replyAt = r.now()))
            if (s.steps.length > 2 && s.steps != d.steps) put((book[d.id] ?: d).copy(steps = s.steps))
        }
    }

    // An older PC says only what it's doing now: its words stay as they were, and the node fills.
    private fun oldStep(steps: String, doing: String): String {
        val a = JSONArray(endStep(steps).ifEmpty { "[]" })
        val at = r.now() / 1000.0 + (r.skew ?: 0.0)
        return a.put(JSONObject().put("doing", doing).put("did", doing).put("at", at).put("how", "running")).toString()
    }

    private fun endStep(steps: String): String {
        if (steps.isEmpty()) return steps
        val a = JSONArray(steps)
        a.optJSONObject(a.length() - 1)?.let { if (it.optString("how") == "running") it.put("how", "done") }
        return a.toString()
    }

    // --- the link ------------------------------------------------------------------------------------------

    /** The PC is back: ask what became of everything it had, then send what waited for this moment. */
    fun hello() {
        for (e in book.all) if (e.source == "desk" && e.under && e.id != desk) put(e.copy(how = "ended", endAt = r.now()))
        val ids = book.all.filter { it.under && it.source != "desk" && it.id !in held }.map(::turn) + Voice.adrift()
        if (ids.isNotEmpty()) r.send(if (r.proto2) Outgoing.status(ids) else Outgoing.resume(ids))
        val typed = held.mapNotNull { book[it] }
        held.clear()
        typed.forEachIndexed { i, e -> if (i == 0 && r.pc.idle) send(e) else put(e.copy(how = "away")) }
        if (fresh == "sending" || fresh == "offline") fresh = ""
    }

    /** The link went. What the PC had may still be running there. */
    fun lost() {
        for (e in book.all) if (e.source != "desk" && e.id !in held && e.under && e.how != "checking") put(e.copy(how = "checking"))
        stopping = null
        if (fresh == "sending" || fresh == "waiting") fresh = "offline"
    }

    /** No address answers: what was typed meanwhile is the user's to decide about. */
    fun away() {
        for (id in held.toList()) book[id]?.let { put(it.copy(how = "away")) }
        held.clear()
    }

    /** [same]: the lines stay, they are this PC's. */
    fun reset(same: Boolean) {
        held.clear()
        arrived.clear()
        stopping = null
        desk = null
        fresh = ""
        if (same) {
            for (e in book.all) if (e.under) put(e.copy(how = "unsure", endAt = r.now()))
        } else {
            book.clear()
            all = true
        }
    }

    // --- a fresh conversation -----------------------------------------------------------------------------

    /** Start fresh: at once when the PC is free, otherwise when it is. */
    fun startFresh() {
        if (fresh == "sending") return
        fresh = if (r.connected) "waiting" else "offline"
        r.touch()
    }

    fun cancelFresh() {
        if (fresh != "sending") fresh = ""
        r.touch()
    }

    fun forgot(m: Incoming.Ack): Boolean {
        if (freshId.isEmpty() || m.id != freshId) return false
        freshId = ""
        fresh = if (m.ok) "" else "failed"
        if (m.ok) put(Entry("fresh-" + m.id, at = r.now(), fresh = true, how = "done"))
        return true
    }

    private val UNSENT = setOf("away", "waiting", "still", "notsent", "busy")
    private val LATE = setOf("replied", "ended", "unsure", "lost")
    const val LIMIT = 4_000
    private const val WAIT_MS = 120_000L
    private const val FRESH_S = 30.0
}
