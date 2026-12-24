package app.auren.core

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt

/** What Auren sent to this phone, and the files of it that were fetched. The PC keeps its own copy of it all. */
object Inbox {
    private class Down(val total: Long) {
        var done = 0L
        var job: Job? = null
        val result = CompletableDeferred<File?>()
    }

    private val r get() = Remote
    /** Newest first. */
    var items: List<InboxItem> = emptyList()
        private set
    private var last = 0L                               // the newest id the PC has sent
    private var resetAt = 0L                            // when the PC's inbox turned out to be a new one (I14)
    private val here = HashMap<Long, String>()          // files on this phone
    private val downs = LinkedHashMap<Long, Down>()
    private val failed = HashMap<Long, String>()        // stopped, space, gone, offline
    private val slots = Semaphore(2)
    private var list = JSONArray()                      // [items] for the app, rebuilt only when they change

    fun load() {
        val p = r.paired ?: return
        val saved = r.store.inbox.load(p.owner)
        items = saved.items
        last = saved.last
        list = JSONArray(items.map(::shown))
        scan(p)
    }

    /** Which files are still in the cache: Android may have made room there. */
    private fun scan(p: Pc) {
        val dir = folder(p)
        val g = r.gen
        r.scope.launch(Dispatchers.Main) {
            val found = withContext(Dispatchers.IO) {
                dir.listFiles().orEmpty().mapNotNull { d ->
                    val f = d.listFiles().orEmpty().firstOrNull { it.isFile && it.name != PART } ?: return@mapNotNull null
                    (d.name.toLongOrNull() ?: return@mapNotNull null) to f.path
                }
            }
            if (g != r.gen) return@launch
            for ((id, path) in found) if (id !in here) here[id] = path
            r.touch()
        }
    }

    private fun save() {
        list = JSONArray(items.map(::shown))
        val p = r.paired ?: return
        val now = items
        val to = last
        r.scope.launch(r.writer) { runCatching { r.store.inbox.save(p.owner, to, now) } }
        r.touch()
    }

    private fun shown(i: InboxItem) = i.toJson().put("at", (i.at * 1000).toLong())

    fun json(): JSONObject = Mirror.obj("items" to list, "seen" to r.store.inboxSeen, "resetAt" to resetAt)

    /** Item id to its file: `{path}`, `{done, total}` in MB, or `{failed}`. */
    fun files(): JSONObject = JSONObject().apply {
        for ((id, path) in here) put("$id", Mirror.obj("path" to path))
        for ((id, why) in failed) put("$id", Mirror.obj("failed" to why))
        for ((id, d) in downs) put("$id", Mirror.obj("done" to mb(d.done), "total" to mb(d.total)))
    }

    private fun mb(n: Long) = (n / 100_000.0).roundToInt() / 10.0

    // --- what the PC sends -----------------------------------------------------------------------------

    /** The PC's newest id. Lower than the last one it sent: its inbox was emptied or replaced, so start over. */
    fun hello(newest: Long) {
        if (newest < last) {
            drop(items.map { it.id })
            items = emptyList()
            last = 0
            r.store.inboxSeen = 0
            resetAt = r.now()
            save()
        }
        r.send(Outgoing.sync(last))
    }

    fun add(item: InboxItem) {
        val fresh = item.id > last
        items = (listOf(item) + items.filter { it.id != item.id }).sortedByDescending { it.id }.take(Store.KEEP)
        last = maxOf(last, item.id)
        if (item.request.isNotEmpty() && item.device == r.me) Requests.file(item.request, item.id)
        save()
        if (fresh) Notices.arrived(item)
    }

    /** Everything up to [id] was looked at. */
    fun seen(id: Long) {
        if (id > r.store.inboxSeen) r.store.inboxSeen = id
        Notices.inboxSeen()
        r.touch()
    }

    // --- files -----------------------------------------------------------------------------------------

    private fun folder(p: Pc) = File(File(r.app.cacheDir, "inbox"), p.owner.replace(Regex("[^\\w.-]"), "_"))

    /** A name that is safe on any file system and can't leave its folder. */
    fun clean(name: String): String =
        name.replace(Regex("""[/\\:*?"<>|\p{Cntrl}]"""), "_").trimStart('.').trim().takeLast(120).ifEmpty { "file" }

    /** Fetch the item's file, unless it is here or on its way. */
    fun fetch(id: Long) {
        if (id in here || id in downs) return
        val f = items.firstOrNull { it.id == id }?.file ?: return
        val p = r.paired ?: return
        failed.remove(id)
        val d = Down(f.size)
        downs[id] = d
        d.job = r.scope.launch {
            var file: File? = null
            var why = "stopped"
            try {
                file = slots.withPermit { download(p, id, f, d) }
            } catch (e: CancellationException) {
                why = ""
            } catch (e: IOException) {
                why = when {
                    e is Http.Refused && e.code == 404 -> "gone"
                    Http.full(e, r.app.cacheDir, f.size - d.done) -> "space"
                    !r.connected -> "offline"
                    else -> "stopped"
                }
            }
            if (downs[id] === d) {
                downs.remove(id)
                if (file != null) here[id] = file.path else if (why.isNotEmpty()) failed[id] = why
            }
            d.result.complete(file)
            r.touch()
        }
        r.touch()
    }

    private suspend fun download(p: Pc, id: Long, f: InboxFile, d: Down): File {
        val dir = File(folder(p), "$id")
        val part = File(dir, PART)
        val to = File(dir, clean(f.name))
        var told = 0L
        return Http.pc(p, "/v1/inbox/$id/file") { res ->
            if (!res.isSuccessful) throw Http.Refused(res.code, "HTTP ${res.code}")
            if (!dir.isDirectory && !dir.mkdirs()) throw IOException("couldn't make the folder")
            try {
                val body = res.body ?: throw IOException("empty answer")
                body.byteStream().use { from ->
                    part.outputStream().use { out ->
                        val buf = ByteArray(64 * 1024)
                        var n = 0L
                        while (true) {
                            val got = from.read(buf)
                            if (got < 0) break
                            out.write(buf, 0, got)
                            n += got
                            val now = System.nanoTime() / 1_000_000
                            if (now - told > 100) {
                                told = now
                                val at = n
                                r.scope.launch(Dispatchers.Main) { d.done = at; r.touch() }
                            }
                        }
                    }
                }
                if (!part.renameTo(to)) throw IOException("couldn't keep the file")
                to
            } finally {
                part.delete()
            }
        }
    }

    fun cancel(id: Long) {
        val d = downs.remove(id) ?: return
        d.job?.cancel()
        d.result.complete(null)
        r.touch()
    }

    /** The item's file, fetched first when it isn't here. Null when it didn't come: [files] says why. */
    private suspend fun need(id: Long): File? {
        here[id]?.let { path ->
            val f = File(path)
            if (withContext(Dispatchers.IO) { f.isFile }) return f
            here.remove(id)
        }
        fetch(id)
        return downs[id]?.result?.await() ?: here[id]?.let(::File)
    }

    // --- what the user does with one ----------------------------------------------------------------------

    private fun mime(f: InboxFile): String {
        if (f.mime.isNotBlank() && f.mime != "application/octet-stream") return f.mime
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(f.name.substringAfterLast('.', "").lowercase()) ?: "*/*"
    }

    private fun uri(f: File): Uri = FileProvider.getUriForFile(r.app, "${r.app.packageName}.files", f)

    /** Open the item in another app: "ok", "noapp", or "" when its file didn't come. */
    suspend fun open(id: Long): String {
        val item = items.firstOrNull { it.id == id } ?: return "gone"
        if (item.kind == "link") return Phone.browse(item.url)
        val f = need(id) ?: return ""
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri(f), mime(item.file!!))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            r.app.startActivity(i)
            "ok"
        } catch (e: ActivityNotFoundException) {
            "noapp"
        }
    }

    /** Keep a copy in Downloads: "saved", "space", "failed", or "" when the file didn't come. */
    suspend fun keep(id: Long): String {
        val item = items.firstOrNull { it.id == id } ?: return "gone"
        val f = need(id) ?: return ""
        val type = mime(item.file ?: return "gone")
        return withContext(Dispatchers.IO) {
            val db = r.app.contentResolver
            var at: Uri? = null
            try {
                at = db.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, clean(item.file.name))
                    if (type != "*/*") put(MediaStore.Downloads.MIME_TYPE, type)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }) ?: throw IOException("no place in Downloads")
                (db.openOutputStream(at) ?: throw IOException("couldn't write there")).use { out -> f.inputStream().use { it.copyTo(out) } }
                db.update(at, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
                "saved"
            } catch (e: Exception) {
                at?.let { runCatching { db.delete(it, null, null) } }
                if (Http.full(e, Environment.getExternalStorageDirectory(), f.length())) "space" else "failed"
            }
        }
    }

    /** Hand items to another app. Files are fetched first. */
    suspend fun share(ids: List<Long>): String {
        val picked = ids.mapNotNull { id -> items.firstOrNull { it.id == id } }
        val words = picked.filter { it.file == null }.joinToString("\n") { it.url.ifEmpty { it.text } }
        val files = picked.filter { it.file != null }.map { it to (need(it.id) ?: return "") }
        if (files.isEmpty()) return if (words.isEmpty()) "gone" else Phone.shareText(words)
        val uris = ArrayList(files.map { uri(it.second) })
        val types = files.map { mime(it.first.file!!) }.distinct()
        val type = types.singleOrNull() ?: if (types.all { it.startsWith("image/") }) "image/*" else "*/*"
        val i = if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
        else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        if (words.isNotEmpty()) i.putExtra(Intent.EXTRA_TEXT, words)
        i.type = type
        // The chooser reads the pictures for its preview, so it needs the grant as well.
        i.clipData = ClipData.newRawUri(null, uris[0]).apply { uris.drop(1).forEach { addItem(ClipData.Item(it)) } }
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return Phone.choose(i)
    }

    /** Take items off this phone. */
    fun remove(ids: List<Long>) {
        val gone = ids.toSet()
        drop(ids)
        items = items.filter { it.id !in gone }
        save()
    }

    fun clear() = remove(items.map { it.id })

    /** Files fetched so far go; the items stay and can fetch them again. */
    fun clearDownloads() {
        drop(here.keys.toList())
        r.touch()
    }

    private fun drop(ids: List<Long>) {
        val p = r.paired
        val dirs = if (p == null) emptyList() else ids.map { File(folder(p), "$it") }
        for (id in ids) {
            cancel(id)
            here.remove(id)
            failed.remove(id)
        }
        r.scope.launch(r.writer) { dirs.forEach { it.deleteRecursively() } }
    }

    /** Another pairing: nothing of this one stays. */
    fun reset() {
        for (id in downs.keys.toList()) cancel(id)
        here.clear()
        failed.clear()
        items = emptyList()
        last = 0
        resetAt = 0
        list = JSONArray()
        r.store.inboxSeen = 0
        val old = File(r.app.cacheDir, "inbox").listFiles().orEmpty()
        r.scope.launch(r.writer) {
            runCatching { r.store.inbox.save("", 0, emptyList()) }
            old.forEach { it.deleteRecursively() }
        }
        Notices.inboxSeen()
    }

    private const val PART = ".part"
}
