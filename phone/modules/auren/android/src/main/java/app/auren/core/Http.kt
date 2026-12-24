package app.auren.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okio.BufferedSink
import java.io.File
import java.io.IOException
import kotlin.coroutines.resumeWithException

/** Single requests to the paired PC, beside the WebSocket: files, shares and the end of a pairing. */
object Http {
    /** The PC answered, but not with what was asked for. */
    class Refused(val code: Int, message: String) : IOException(message)

    /** Send the call and [read] its answer off the main thread. Leaving the coroutine cancels the call. */
    suspend fun <T> await(call: Call, read: (Response) -> T): T = suspendCancellableCoroutine { c ->
        c.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = c.resumeWithException(e)
            override fun onResponse(call: Call, response: Response) = c.resumeWith(runCatching { response.use(read) })
        })
    }

    /**
     * Ask [p] on the address that works now, or else on each it may be reached on. An address that never answered
     * makes room for the next one; once the PC has answered, that is the answer.
     */
    suspend fun <T> pc(p: Pc, path: String, make: Request.Builder.() -> Unit = {}, read: (Response) -> T): T {
        val lans = withContext(Dispatchers.IO) { Remote.net.wifi() }
        val live = Remote.host.takeIf { Remote.paired == p }
        var why: IOException? = null
        for (h in (listOfNotNull(live) + tryOrder(p.hosts, lans.map { it.ip to it.prefix }, p.last)).distinct()) {
            val req = Request.Builder().url(p.base(h) + path).header("Authorization", "Bearer ${p.token}").apply(make).build()
            var answered = false
            try {
                return await(Remote.net.client(p.fp, Remote.net.netOf(h, lans)).newCall(req)) {
                    answered = true
                    read(it)
                }
            } catch (e: IOException) {
                if (answered) throw e
                why = why ?: e
            }
        }
        throw why ?: IOException("no address to try")
    }

    /** A JSON body that says how much of it is out. [written] is called from the network's thread. */
    class Body(private val json: ByteArray, private val written: (Long, Long) -> Unit = { _, _ -> }) : RequestBody() {
        /** All of it went out at least once, so the PC may have it even without an answer. */
        @Volatile var out = false
            private set

        override fun contentType() = "application/json".toMediaType()
        override fun contentLength() = json.size.toLong()
        override fun writeTo(sink: BufferedSink) {
            var at = 0
            while (at < json.size) {
                val n = minOf(CHUNK, json.size - at)
                sink.write(json, at, n)
                sink.flush()
                at += n
                written(at.toLong(), json.size.toLong())
            }
            out = true
        }
    }

    fun full(e: Throwable, dir: File? = null, need: Long = 0): Boolean {
        var c: Throwable? = e
        while (c != null) {
            if ("ENOSPC" in c.message.orEmpty() || "No space left" in c.message.orEmpty()) return true
            c = c.cause.takeIf { it !== c }
        }
        return dir != null && need > 0 && dir.usableSpace in 0 until need
    }

    private const val CHUNK = 32 * 1024
}
