package app.auren.core

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException

/** What another app handed over through Android's share sheet, on its way to the PC. One at a time. */
object Sharing {
    /** [kind]: text, link, image, or "" when it is none Auren takes. */
    class Shared(val kind: String, val text: String = "", val image: Uri? = null, val type: String = "")

    private val r get() = Remote
    private var shared: Shared? = null
    private var step = "ready"                          // ready, sending, unsure, sent, failed
    private var action = ""
    private var why = ""                                // busy, offline, size, read, long, unpaired, unknown, other
    private var text = ""                               // the PC's own reason
    @Volatile private var percent = 0                   // compared on the network's thread
    private var request = ""                            // the line an "ask" started
    private val ids = HashMap<String, String>()         // one id for one thing to do, however often it is tried
    private var job: Job? = null

    fun json(): JSONObject? = shared?.let {
        Mirror.obj("kind" to it.kind, "text" to it.text, "image" to it.image?.toString().orEmpty(), "step" to step,
            "action" to action, "why" to why, "reason" to text, "percent" to percent, "request" to request)
    }

    fun open(i: Intent?) {
        job?.cancel()
        ids.clear()
        shared = read(i)
        reset()
    }

    /** The sheet is gone. An upload under way ends with it. */
    fun close() {
        job?.cancel()
        shared = null
        reset()
    }

    private fun reset() {
        step = "ready"
        action = ""
        why = ""
        text = ""
        percent = 0
        request = ""
        r.touch()
    }

    private fun read(i: Intent?): Shared {
        if (i?.action != Intent.ACTION_SEND) return Shared("")
        val type = i.type.orEmpty()
        if (type.startsWith("image/")) {
            val uri = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            else @Suppress("DEPRECATION") i.getParcelableExtra(Intent.EXTRA_STREAM)
            // Only what another app offers: a file:// path would be this app's own.
            return if (uri?.scheme == "content") Shared("image", image = uri, type = type) else Shared("")
        }
        val said = i.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        if (said.isEmpty()) return Shared("")
        return Shared(if (Regex("^https?://\\S+$").matches(said)) "link" else "text", said)
    }

    /** Do [to] with it: ask, clipboard or open. [words]: the shared text, trimmed by the user or not. */
    fun send(to: String, note: String, words: String) {
        val s = shared ?: return
        if (job?.isActive == true || s.kind.isEmpty()) return
        val said = if (s.kind == "image") "" else words.trim()
        reset()
        action = to
        val p = r.paired ?: return fail("unpaired")
        if (to != "clipboard" && said.length > Requests.LIMIT) return fail("long")
        step = "sending"
        job = r.scope.launch {
            try {
                deliver(p, s, to, note.trim(), said)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                fail("read")
            }
        }
        r.touch()
    }

    fun cancel() {
        job?.cancel()
        reset()
    }

    private suspend fun deliver(p: Pc, s: Shared, to: String, note: String, said: String) {
        val id = ids.getOrPut("$to\n$note\n$said") { r.newId() }
        val body = withContext(Dispatchers.Default) {
            val img = s.image?.let { image(it, s.type) ?: return@withContext null }
            Http.Body(Outgoing.share(id, s.kind, to, said, note, img?.first, img?.second).toByteArray()) { done, all ->
                val now = (100 * done / all).toInt()
                if (now != percent) r.scope.launch(Dispatchers.Main) {
                    if (step == "sending") percent = now
                    r.touch()
                }
            }
        } ?: return fail("size")
        var tries = 0
        while (true) {
            try {
                val (code, o) = Http.pc(p, "/v1/share", { post(body) }) {
                    it.code to runCatching { JSONObject(it.body?.string().orEmpty()) }.getOrDefault(JSONObject())
                }
                return said(id, code, o, s, to, note, said)
            } catch (e: IOException) {
                // Half a body is no request, so without all of it out nothing happened there. With all of it, the
                // same id asks again: the PC does it once, however often it hears it.
                if (!body.out) return fail("offline")
                if (++tries > TRIES) return fail("unknown")
                step = "unsure"
                r.touch()
                delay(2_000L * tries)
            }
        }
    }

    private fun said(id: String, code: Int, o: JSONObject, s: Shared, to: String, note: String, words: String) {
        val status = o.optString("status")
        when {
            status == "ok" || status == "in progress" -> {
                if (to == "ask") {
                    request = id
                    Requests.shared(id, note.ifEmpty { words.ifEmpty { "Shared an image" } })
                }
                step = "sent"
                r.feel.play(Cue.SENT)
                r.touch()
            }
            status == "busy" -> fail("busy")
            code == 401 -> fail("unpaired")
            code == 413 -> fail("size")
            else -> {
                text = status.removePrefix("error: ").ifEmpty { o.optString("error") }.replaceFirstChar { it.uppercase() }
                fail("other")
            }
        }
    }

    private fun fail(reason: String) {
        step = "failed"
        why = reason
        r.feel.play(Cue.ERROR)
        r.touch()
    }

    /**
     * The picture as base64 and its type, or null when it's too big. A photo is made no larger than anything the
     * PC does with it needs; a small picture goes as it is. Throws when it can't be read.
     */
    private fun image(uri: Uri, type: String): Pair<String, String>? {
        val db = r.app.contentResolver
        val real = db.getType(uri) ?: type
        if (real in setOf("image/png", "image/jpeg", "image/webp")) {
            val raw = db.openInputStream(uri)?.use { from ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(64 * 1024)
                while (out.size() <= AS_IS) {
                    val n = from.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            } ?: throw IOException("nothing to read")
            if (raw.isEmpty()) throw IOException("nothing to read")
            if (raw.size <= AS_IS) return Base64.encodeToString(raw, Base64.NO_WRAP) to real
        }
        val bmp = ImageDecoder.decodeBitmap(ImageDecoder.createSource(db, uri)) { d, info, _ ->
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val long = maxOf(info.size.width, info.size.height)
            if (long > SIDE) d.setTargetSize(maxOf(1, info.size.width * SIDE / long), maxOf(1, info.size.height * SIDE / long))
        }
        val out = ByteArrayOutputStream()
        val png = bmp.hasAlpha()
        bmp.compress(if (png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, 88, out)
        bmp.recycle()
        if (out.size() > MAX) return null
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP) to if (png) "image/png" else "image/jpeg"
    }

    private const val TRIES = 4
    private const val SIDE = 2560
    private const val AS_IS = 3 * 1024 * 1024
    private const val MAX = 14 * 1024 * 1024            // base64 of it stays under the PC's 20 MB
}
