package app.auren.core

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * One request, from typing it to how it ended: what the app draws as a line. [how] is where it stands:
 *
 * - on the phone: "away" (the PC is out of reach, the user decides), "waiting" (Send when back), "still" (two
 *   minutes later: still want this sent?), "notsent" (it surely didn't arrive, [why] says so), "busy"
 * - under way: "sending", "sent", "checking" (the link went while it was), "stopping"
 * - over: "done", "replied" (an older PC, which doesn't say how it ended), "ended" (the same without a reply),
 *   "asked", "failed", "stopped", "nothing", "no", "late", "gone", "answeredDesk"
 * - nobody knows: "unsure" (it may have run), "lost" (it arrived, its reply is gone)
 *
 * A row with [fresh] is not a request: a fresh conversation started there.
 */
data class Entry(
    val id: String,
    val text: String = "",
    val at: Long = 0,                    // when it was asked, this phone's clock
    val source: String = "typed",        // typed, voice, handsfree, share, desk
    val how: String = "sending",
    val why: String = "",
    val reply: String = "",
    val replyAt: Long = 0,
    val endAt: Long = 0,
    val began: Boolean? = null,          // whether anything may have been done; null: the PC didn't say
    val steps: String = "",              // JSON, as the PC sent them
    val run: String = "",                // the run of Auren that took it
    val asks: List<Answered> = emptyList(),
    val files: List<Long> = emptyList(), // the inbox items it sent here
    val model: String = "",              // "codex" when Codex stepped in for Claude
    val answers: String = "",            // the id of the turn my Yes or No started, whose end is this line's end
    val fresh: Boolean = false,
) {
    val open get() = !fresh && how in OPEN
    /** The PC has it, or may have it, and hasn't said how it ended. */
    val under get() = !fresh && how in UNDER

    fun toJson(): JSONObject = JSONObject().put("id", id).put("at", at).apply {
        if (fresh) {
            put("fresh", true)
            return@apply
        }
        put("text", text); put("source", source); put("how", how)
        if (why.isNotEmpty()) put("why", why)
        if (reply.isNotEmpty()) put("reply", reply)
        if (replyAt > 0) put("replyAt", replyAt)
        if (endAt > 0) put("endAt", endAt)
        if (began != null) put("began", began)
        if (steps.isNotEmpty()) put("steps", JSONArray(steps))
        if (run.isNotEmpty()) put("run", run)
        if (asks.isNotEmpty()) put("asks", JSONArray(asks.map { it.toJson() }))
        if (files.isNotEmpty()) put("files", JSONArray(files))
        if (model.isNotEmpty()) put("model", model)
        if (answers.isNotEmpty()) put("answers", answers)
    }

    companion object {
        val UNDER = setOf("sending", "sent", "checking", "stopping")
        val OPEN = UNDER + setOf("waiting", "away", "still")

        fun from(o: JSONObject): Entry? {
            val id = o.optString("id").ifEmpty { return null }
            val asks = o.optJSONArray("asks")
            val files = o.optJSONArray("files")
            return Entry(
                id, o.optString("text"), o.optLong("at"), o.optString("source", "typed"), o.optString("how", "unsure"),
                o.optString("why"), o.optString("reply"), o.optLong("replyAt"), o.optLong("endAt"),
                if (o.has("began")) o.optBoolean("began") else null,
                o.optJSONArray("steps")?.toString().orEmpty(), o.optString("run"),
                if (asks == null) emptyList() else (0 until asks.length()).mapNotNull { asks.optJSONObject(it)?.let(Answered::from) },
                if (files == null) emptyList() else (0 until files.length()).map { files.optLong(it) },
                o.optString("model"), o.optString("answers"), o.optBoolean("fresh"),
            )
        }
    }
}

/** A question on the way, and how it was settled: "yes", "no", "late", "gone". [by] is "desk" or "phone". */
data class Answered(val ask: String, val question: String, val how: String, val by: String, val at: Long) {
    fun toJson(): JSONObject = JSONObject().put("ask", ask).put("question", question).put("how", how).put("by", by).put("at", at)

    companion object {
        fun from(o: JSONObject) = Answered(o.optString("ask"), o.optString("question"), o.optString("how"), o.optString("by"), o.optLong("at"))
    }
}

/** What a reconnected phone learned about a request it was waiting for ([settle]). */
object Outcomes {
    /**
     * What the PC's status answer makes of [e]. "never" from the same run of Auren that was up when it was sent
     * means it surely didn't arrive; from another run nobody can tell, so sending again is the user's call.
     */
    fun settle(e: Entry, fate: Fate, run: String): Entry = when (fate.how) {
        "running" -> e.copy(how = if (e.how == "stopping") "stopping" else "sent", run = run)
        "never" -> if (e.run == run && e.how != "stopping") e.copy(how = "notsent", began = false) else e.copy(how = "unsure")
        else -> finish(e, fate).let {
            // It ran to its end, but the reply was kept only ten minutes on the PC.
            if (it.how == "done" && it.reply.isEmpty() && fate.text.isEmpty() && e.source != "share") it.copy(how = "lost") else it
        }
    }

    /** [e] ended as [fate] says. A reply that came before stays. */
    fun finish(e: Entry, fate: Fate): Entry {
        val how = when (fate.how) {
            "done", "asked", "failed", "stopped", "nothing" -> fate.how
            "draft" -> "nothing"
            "unanswered" -> "unanswered"
            else -> if (e.reply.isNotEmpty()) "replied" else "ended"
        }
        // The answer to a question ends the request it was asked in: a "no" there is that line's end.
        val settled = if (how == "done" && e.asks.lastOrNull()?.how == "no") "no" else how
        return e.copy(how = settled, began = fate.began ?: e.began, why = if (how == "failed") fate.text else e.why,
            steps = joinSteps(e.steps, fate.steps))
    }

    /** The steps of the turn before a question, and of the one after it, as one list. */
    fun joinSteps(before: String, after: String): String {
        if (after.isEmpty()) return before
        if (before.isEmpty()) return after
        val a = JSONArray(before)
        val b = JSONArray(after)
        val first = b.optJSONObject(0)?.optDouble("at") ?: return before
        val out = JSONArray()
        for (i in 0 until a.length()) a.optJSONObject(i)?.takeIf { it.optDouble("at") < first }?.let(out::put)
        for (i in 0 until b.length()) out.put(b.opt(i))
        return out.toString()
    }
}

/** A message that is only a yes or a no. While a question is open it isn't sent: it isn't an answer either. */
fun bareAnswer(text: String): Boolean =
    text.trim().trimEnd('.', '!', ',', '?').lowercase().replace(Regex("[\\s,]+"), " ") in BARE

private val BARE = setOf(
    "yes", "y", "yeah", "yep", "yup", "sure", "ok", "okay", "do it", "go ahead", "yes please", "yes do it", "yes go ahead",
    "send it", "yes send it", "confirm", "confirmed", "approve", "approved", "please do", "no", "n", "nope", "nah", "no thanks",
    "don't", "dont", "cancel", "stop", "never mind", "nevermind", "haan", "ha", "nahi", "theek hai",
)

/**
 * The requests this phone keeps, newest last. In memory, and in one file of JSON lines when history is on: the
 * last line for an id wins and `{"id", "gone": true}` drops it, so a change is one short append. Call it from
 * one thread; [flush] writes and may run on another.
 */
class Book(private val file: File, private val cap: Int = CAP) {
    private val rows = LinkedHashMap<String, Entry>()
    private val dirty = LinkedHashSet<String>()      // to append at the next flush
    private var written = 0                          // lines in the file: rewritten when most are old
    private var rewrite = false
    var keep = true                                  // false: history is off, nothing goes to disk
        set(on) {
            if (field != on) rewrite = true
            field = on
        }

    val all: List<Entry> get() = rows.values.toList()
    operator fun get(id: String): Entry? = rows[id]
    fun last(where: (Entry) -> Boolean): Entry? = rows.values.lastOrNull(where)

    fun load() {
        val lines = try { file.readLines() } catch (e: Exception) { return }
        written = lines.size
        for (line in lines) {
            val o = try { JSONObject(line) } catch (e: Exception) {
                rewrite = true               // the app died writing it: the next append mustn't join it
                continue
            }
            val id = o.optString("id")
            if (o.optBoolean("gone")) rows.remove(id) else Entry.from(o)?.let { rows[id] = it }
        }
        val sorted = rows.values.sortedBy { it.at }
        rows.clear()
        sorted.forEach { rows[it.id] = it }
    }

    fun put(e: Entry) {
        rows[e.id] = e
        dirty += e.id
        while (rows.size > cap) drop(rows.keys.first())
    }

    fun drop(id: String) {
        if (rows.remove(id) != null) dirty += id
    }

    fun clear(where: (Entry) -> Boolean = { true }): List<String> {
        val ids = rows.values.filter(where).map { it.id }
        ids.forEach(rows::remove)
        if (ids.isNotEmpty()) rewrite = true
        return ids
    }

    /** Newest [n] before the row [before] (null: from the end), oldest first. */
    fun page(before: String?, n: Int): List<Entry> {
        val list = all
        val end = if (before == null) list.size else list.indexOfFirst { it.id == before }.let { if (it < 0) list.size else it }
        return list.subList(maxOf(0, end - n), end)
    }

    /** What to write now, or null for nothing. Take it on the owner's thread and run it on any one other. */
    fun flush(): (() -> Unit)? {
        val whole = rewrite || written + dirty.size > 2 * rows.size + 64
        if (!whole && dirty.isEmpty()) return null
        if (!keep) {
            dirty.clear()
            if (!rewrite) return null
            rewrite = false
            written = 0
            return { file.delete() }
        }
        val out = if (whole) rows.values.map { it.toJson().toString() }
        else dirty.map { id -> (rows[id]?.toJson() ?: JSONObject().put("id", id).put("gone", true)).toString() }
        dirty.clear()
        rewrite = false
        written = if (whole) out.size else written + out.size
        return { if (whole) replace(out) else append(out) }
    }

    private fun append(lines: List<String>) {
        file.parentFile?.mkdirs()
        file.appendText(lines.joinToString("") { it + "\n" })
    }

    private fun replace(lines: List<String>) {
        file.parentFile?.mkdirs()
        val tmp = File.createTempFile(file.name, ".tmp", file.parentFile)
        try {
            tmp.writeText(lines.joinToString("") { it + "\n" })
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally {
            tmp.delete()
        }
    }

    companion object {
        const val CAP = 2_000
    }
}
