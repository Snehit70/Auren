package app.auren.core

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.EventListener
import okhttp3.Handshake
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException

/**
 * Pairing with a PC: the code from its screen goes to the address in it that answers with the right certificate.
 * The PC this phone had stays as it was until the new one has said yes.
 */
object Pairer {
    /** [step]: looking, checking, pairing, done, failed. [why]: used, cancelled, tries, reach, refused, identity, other. */
    class Try(val pc: String, val link: Pairing) {
        var step = "looking"
        var why = ""
        var text = ""                                   // the PC's own words, for a failure without a kind
        var cert = ""                                   // the certificate that answered instead
        var until = 0L                                  // when to try again, after too many tries
        var first = false                               // the first phone on this PC: its conversation started afresh
    }

    private val r get() = Remote
    private var now: Try? = null
    private var job: Job? = null

    fun json(): JSONObject? = now?.let {
        Mirror.obj("step" to it.step, "why" to it.why, "text" to it.text, "pc" to it.pc, "cert" to it.cert,
            "want" to it.link.fp, "until" to it.until, "first" to it.first)
    }

    /** What the text of a code or a link is: `{pc, same}`, or `{bad}`: "new" for a newer app's code, else "no". */
    fun read(text: String): JSONObject {
        val p = Pairing.parse(text) ?: return Mirror.obj("bad" to if (Pairing.tooNew(text)) "new" else "no")
        return Mirror.obj("pc" to p.pc, "same" to (p.fp == r.paired?.fp))
    }

    /** [text] is a code or a link; empty tries the last one again. */
    fun start(text: String): Boolean {
        val link = (if (text.isEmpty()) now?.link else Pairing.parse(text)) ?: return false
        cancel()
        val t = Try(link.pc, link)
        now = t
        job = r.scope.launch { run(t) }
        r.touch()
        return true
    }

    /** Leave it, or close what it came to. */
    fun cancel() {
        job?.cancel()
        job = null
        now = null
        r.touch()
    }

    private suspend fun run(t: Try) {
        val link = t.link
        val lans = withContext(Dispatchers.IO) { r.net.wifi() }
        val body = JSONObject().put("code", link.code).put("name", Net.deviceName()).toString()
        val misses = ArrayList<Miss>()
        for (h in tryOrder(link.hosts, lans.map { it.ip to it.prefix }, null)) {
            // The code goes out only after the certificate matched: that check is part of opening the connection.
            val client = steps(r.net.client(link.fp, r.net.netOf(h, lans)), t)
            val req = Request.Builder().url("https://$h:${link.port}/v1/pair").post(body.toRequestBody("application/json".toMediaType())).build()
            try {
                val (code, answer) = Http.await(client.newCall(req)) { it.code to it.body?.string().orEmpty() }
                val o = runCatching { JSONObject(answer) }.getOrDefault(JSONObject())
                if (code != 200) return refused(t, code, o.optString("error"))
                val dev = o.optJSONObject("device")
                val token = o.optString("token")
                if (dev == null || token.isEmpty()) return fail(t, "other")
                done(t, Pc((pcAddrs(o.optJSONArray("addrs")).first + h).distinct(), link.port, token, dev.optString("id"),
                    o.optString("pc").ifBlank { link.pc }, link.fp, last = h), o.optBoolean("first"))
                return
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                misses += Net.miss(e)
                Net.got(e).let { if (it.isNotEmpty()) t.cert = it }
                step(t, "looking")
            }
        }
        when (Net.round(misses)) {
            "identity" -> fail(t, "identity")
            "refused" -> fail(t, "refused")
            else -> fail(t, "reach")
        }
    }

    /** The same client, telling how far the connection got. */
    private fun steps(c: OkHttpClient, t: Try) = c.newBuilder().eventListener(object : EventListener() {
        override fun secureConnectStart(call: Call) = tell(t, "checking")
        override fun secureConnectEnd(call: Call, handshake: Handshake?) = tell(t, "pairing")
        override fun connectionAcquired(call: Call, connection: okhttp3.Connection) = tell(t, "pairing")
    }).build()

    private fun tell(t: Try, step: String) {
        r.scope.launch(Dispatchers.Main) { if (t.step != "done" && t.step != "failed") step(t, step) }
    }

    private fun step(t: Try, step: String) {
        t.step = step
        r.touch()
    }

    private fun refused(t: Try, code: Int, error: String) {
        when {
            code == 429 -> {
                t.until = r.now() + 60_000
                fail(t, "tries")
            }
            code == 403 && "too many" in error -> fail(t, "cancelled")
            code == 403 -> fail(t, "used")
            else -> {
                t.text = error
                fail(t, "other")
            }
        }
    }

    private fun fail(t: Try, why: String) {
        t.why = why
        step(t, "failed")
        r.feel.play(Cue.ERROR)
    }

    private fun done(t: Try, p: Pc, first: Boolean) {
        val old = r.paired
        t.first = first
        r.paired(p)
        r.feel.play(Cue.ANSWERED)
        step(t, "done")
        // The key this phone had before is no use to anyone now. If its PC is away, it stays there until revoked.
        if (old != null) r.scope.launch { runCatching { leave(old) } }
    }

    private suspend fun leave(p: Pc) = Http.pc(p, "/v1/pair", { delete() }) { if (!it.isSuccessful && it.code != 401) throw IOException("HTTP ${it.code}") }

    /**
     * Unpair: the key is removed on the PC first, if it can be reached, then everything here goes. False when the
     * PC didn't confirm it, so the app shows the command that does it there.
     */
    suspend fun unpair(): Boolean {
        val p = r.paired ?: return true
        val told = r.connected && runCatching { leave(p) }.isSuccess
        r.unpaired()
        return told
    }
}
