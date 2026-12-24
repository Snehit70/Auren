package app.auren.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * The question Auren waits for a Yes or No on, and what became of the ones before. An answer names the
 * question it's for, goes out once and only while connected; the PC says how it was taken.
 */
object Questions {
    /** My answer, on its way. [status]: sending, or busy when the PC refused it and the question is still open. */
    class Sent(val ask: String, val yes: Boolean, val id: String, val at: Long, var status: String = "sending")

    var sent: Sent? = null
        private set
    /** The question the user put off with Later: it waits in its bar, and hands-free goes on. */
    var aside = ""
        private set
    private val r get() = Remote

    val open: Asking? get() = r.pc.open
    /** A question that covers the screen, or would. */
    val waiting get() = open?.let { it.ask != aside } ?: false

    fun json(): JSONObject? {
        val q = open ?: return null
        return Mirror.obj(
            "ask" to q.ask, "questions" to JSONArray(q.questions.map { it.toJson() }), "complete" to q.complete,
            "until" to Mirror.phoneTime(q.until), "carries" to q.carries, "owner" to (owner(q.ask)?.id.orEmpty()),
            "aside" to (q.ask == aside),
            "answering" to (sent?.takeIf { it.ask == q.ask }
                ?.let { Mirror.obj("yes" to it.yes, "at" to it.at, "status" to it.status) } ?: JSONObject.NULL),
        )
    }

    private fun owner(ask: String): Entry? = Requests.book.last { e -> e.asks.any { it.ask == ask } }

    private fun words(q: Asking) = q.questions.joinToString("\n") { it.question }

    // --- the user -------------------------------------------------------------------------------------------

    /**
     * Answer the question [ask]. Anything but "ok" sent nothing: "closed" (it isn't that question any more),
     * "incomplete" (the PC didn't send all of it, so there is no Yes from here), "sent" (once is enough) or
     * "offline".
     */
    fun answer(ask: String, yes: Boolean): String {
        val q = open ?: return "closed"
        if (q.ask != ask) return "closed"
        if (yes && !q.complete) return "incomplete"
        if (sent?.let { it.ask == ask && it.status == "sending" } == true) return "sent"
        val id = r.newId()
        if (!r.send(Outgoing.answer(id, yes, ask))) return "offline"
        sent = Sent(ask, yes, id, r.now())
        r.touch()
        return "ok"
    }

    /** Later: the question stays open, out of the way. */
    fun later(ask: String, on: Boolean) {
        aside = if (on) ask else ""
        r.touch()
    }

    // --- the PC ---------------------------------------------------------------------------------------------

    fun state(before: AurenState, s: AurenState) {
        val was = before.open
        val q = s.open
        val last = s.lastAsk
        if (last != null && last != before.lastAsk) settled(last)
        if (was != null && was.ask != q?.ask && last?.ask != was.ask) {
            if (q != null && words(q).contains(words(was))) moved(was, q)      // the same question, with more or other words
            else if (s.proto < 2) closed(was)
        }
        if (q != null && q.ask != was?.ask) {
            attach()
            Voice.question()
            r.feel.play(Cue.QUESTION, sound = r.visible)
            Notices.asked()
        }
        if (q == null) aside = ""
        sent?.let { if (it.ask != q?.ask && last?.ask == it.ask) sent = null }     // the PC's last word on it is in
        sweep()
    }

    /** Once the PC is idle it says what's open. A question that isn't was settled, perhaps while the phone was away. */
    private fun sweep() {
        val s = r.pc
        if (!s.idle) return
        for (e in Requests.book.all) {
            val a = e.asks.lastOrNull() ?: continue
            if (e.how != "asked" || a.how.isNotEmpty() || a.ask == s.open?.ask || a.ask == sent?.ask) continue
            val last = s.lastAsk
            if (last?.ask == a.ask) settled(last) else end(e, a.ask, "gone")
        }
    }

    /** Put the open question on the line it came from; a line of its own when nothing here asked for it. */
    fun attach() {
        val q = open ?: return
        val book = Requests.book
        if (owner(q.ask) != null) return
        if (Requests.own != null) return              // its "finished" is on the way and says it stopped to ask
        val from = book.last { e ->
            !e.fresh && (e.how == "asked" || (!r.proto2 && e.how == "replied")) && e.asks.all { it.how.isNotEmpty() } &&
                r.now() - e.endAt < NEAR_MS
        }
        val a = Answered(q.ask, words(q), "", "", 0)
        Requests.put(
            from?.let { it.copy(how = "asked", asks = it.asks + a) }
                ?: Entry("asked-" + r.newId(), "", r.now(), "desk", how = "asked", endAt = r.now(), run = r.pc.run, asks = listOf(a)))
    }

    private fun moved(was: Asking, q: Asking) {
        val e = owner(was.ask) ?: return
        Requests.put(e.copy(asks = e.asks.map { if (it.ask == was.ask) it.copy(ask = q.ask, question = words(q)) else it }))
    }

    /** The PC says how a question ended. It may say more later: a yes whose action then failed. */
    private fun settled(a: LastAsk) {
        val e = owner(a.ask) ?: return
        val news = if (a.failed) e.how != "failed" else e.asks.any { it.ask == a.ask && it.how.isEmpty() }
        val mine = a.by == "phone" && a.device == r.me
        val at = if (a.at > 0) Mirror.phoneTime(a.at) else r.now()
        val done = e.copy(asks = e.asks.map {
            if (it.ask == a.ask) it.copy(how = a.how, by = if (mine) "me" else a.by, at = at) else it
        })
        Requests.put(when {
            a.failed -> done.copy(how = "failed", why = a.why, began = true, endAt = r.now())
            a.how == "late" || a.how == "gone" -> done.copy(how = a.how, endAt = r.now())
            !mine -> done.copy(how = "answeredDesk", why = a.by, endAt = r.now())
            a.how == "no" -> done.copy(how = "no", endAt = r.now())
            else -> carryOn(done, sent?.takeIf { it.ask == a.ask }?.id ?: e.answers)
        })
        if (news) r.feel.play(if (a.failed) Cue.ERROR else Cue.ANSWERED)
    }

    /** After my yes the same line goes on, under the answer's own id. */
    private fun carryOn(e: Entry, id: String): Entry = when {
        id.isEmpty() -> e.copy(how = "lost", endAt = r.now())       // answered before the app was closed: nobody here knows more
        e.how == "asked" -> e.copy(how = "sent", answers = id, run = r.pc.run)
        else -> e
    }

    /** An older PC closed the question without a word on why. */
    private fun closed(was: Asking) {
        val e = owner(was.ask) ?: return
        if (e.asks.last().how.isNotEmpty()) return
        val late = was.until > 0 && Mirror.phoneTime(was.until) <= r.now() + 1_000
        end(e, was.ask, if (late) "late" else "gone")
    }

    private fun end(e: Entry, ask: String, how: String) = Requests.put(
        e.copy(how = how, endAt = r.now(), asks = e.asks.map { if (it.ask == ask) it.copy(how = how, at = r.now()) else it }))

    /** "Check again", when an answer isn't confirmed: ask whether it got there. It is never sent a second time. */
    fun check() {
        sent?.let { if (r.proto2) r.send(Outgoing.status(listOf(it.id))) }
    }

    fun fate(id: String, fate: Fate) {
        if (sent?.id == id && fate.how == "never") sent = null      // it didn't arrive, so the buttons work again
    }

    fun ack(m: Incoming.Ack): Boolean {
        val s = sent ?: return false
        if (m.id != s.id) return false
        val e = owner(s.ask)
        when {
            m.ok || (m.duplicate && !m.busy) -> {
                sent = null
                if (e != null && e.asks.any { it.ask == s.ask && it.how.isEmpty() }) {      // the state hasn't said it yet
                    val done = e.copy(asks = e.asks.map {
                        if (it.ask == s.ask) it.copy(how = if (s.yes) "yes" else "no", by = "me", at = r.now()) else it
                    })
                    Requests.put(if (s.yes) carryOn(done, s.id) else done.copy(how = "no", answers = s.id, endAt = r.now()))
                }
            }
            m.status == "in progress" -> Unit
            m.busy -> s.status = "busy"
            else -> {                                   // it closed while the answer was on its way
                sent = null
                Mirror.note("closed")
                if (e != null && e.asks.any { it.ask == s.ask && it.how.isEmpty() } && open?.ask != s.ask) end(e, s.ask, "gone")
            }
        }
        r.touch()
        return true
    }

    fun hello() {
        sent = null                                     // still open: the answer never got there. Closed: it's settled
        sweep()
        attach()
    }

    fun reset() {
        sent = null
        aside = ""
    }

    private const val NEAR_MS = 20_000L                 // a question follows the end of the turn it came from
}
