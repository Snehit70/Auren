package app.auren.core

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.util.Log
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs

/**
 * The connection to the PC, as the app shows it.
 *
 * [kind]: unpaired, connecting, connected, unreachable, refused (every address that answered refused), identity
 * (something answered that isn't the paired PC), nonet, revoked. Retries keep the kind and set [trying], so
 * the page doesn't flicker between "can't reach" and "connecting".
 */
data class Link(
    val kind: String,
    val via: String = "",
    val host: String = "",
    val trying: Boolean = false,
    val lostAt: Long = 0,                // when a working link went, this phone's clock; 0 when none did
    val cert: String = "",               // the certificate that answered instead of the PC's
    val restarted: Boolean = false,      // Auren was restarted while the link was down
    val phones: Int = 0,                 // how many phones that PC knows; 0 when it doesn't say
)

/**
 * The one connection to the PC, for every screen, the share sheet, the tile and the notifications. It keeps a
 * WebSocket open while something needs it (a screen, hands-free, a request under way), over the PC's address
 * on this Wi-Fi when there is one and over its VPN addresses otherwise, always TLS pinned to the PC's
 * certificate. Nothing is sent twice by itself: after a reconnect it asks what became of what it had sent.
 *
 * All state here, in [Requests], [Questions], [Voice] and [Inbox] belongs to the main thread. Whoever changes
 * some calls [touch]; [Mirror] then hands the app what differs.
 */
object Remote {
    lateinit var app: Application
        private set
    lateinit var store: Store
        private set
    lateinit var net: Net
        private set
    lateinit var feel: Feel
        private set
    /** Reads replies aloud on this phone: Phonon once downloaded, Android's own voice until then. */
    lateinit var speaker: Speaker
        private set
    val ready get() = ::speaker.isInitialized

    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate +
        CoroutineExceptionHandler { _, e -> Log.e("auren", "engine", e) })
    /** One thread for everything that is written, so an older save can't land after a newer one. */
    val writer = Executors.newSingleThreadExecutor { Thread(it, "auren-disk") }.asCoroutineDispatcher()

    @Volatile var paired: Pc? = null
        private set
    var link = Link("unpaired")
        private set(v) {
            if (field == v) return
            field = v
            touch()
        }
    var pc = AurenState()
        private set
    /** The PC's clock minus this phone's, in seconds; null when the PC doesn't tell its time. */
    var skew: Double? = null
        private set
    @Volatile var connected = false                    // the microphone's thread sends too
        private set
    /** Whether a page of the app, or the share sheet, is on screen. */
    var visible = false
        private set
    /** The page of the app the user is on, to open Android's own screens from. */
    var front: Activity? = null
        private set
    /** PC settings changed here that it hasn't confirmed: "voice", "brain", "effort", "codex-effort" to the value. */
    val pending = LinkedHashMap<String, String>()
    val refusals = LinkedHashMap<String, String>()     // the last change of each that didn't take, and why
    private val setIds = HashMap<String, String>()     // request id -> the setting it changes

    @Volatile var socket: WebSocket? = null
        private set
    @Volatile var host: String? = null                 // the address the open connection uses
        private set
    @Volatile var gen = 0                              // bumped on pair/unpair: the old PC's connection is dropped
        private set
    private var loop: Job? = null
    private val wake = Channel<Boolean>(Channel.CONFLATED)
    private val users = Users(scope, GRACE_MS, onLast = {}, onIdle = ::idle)
    private var probing: Job? = null
    private var met = false                            // said hello at least once since the app started

    /** The PC speaks protocol 2: it says how things ended, sends questions whole and takes `approve: false`. */
    val proto2 get() = pc.proto >= 2
    val me get() = paired?.deviceId.orEmpty()
    fun now() = System.currentTimeMillis()
    fun newId() = UUID.randomUUID().toString().substring(0, 12)

    fun init(application: Application) {
        if (ready) return
        app = application
        store = Store(application)
        net = Net(application)
        feel = Feel(application, store)
        speaker = Speaker(application)
        paired = store.pc
        if (paired != null) {
            pc = runCatching { AurenState.from(JSONObject(store.state)) }.getOrDefault(AurenState())
            link = Link("connecting")
        }
        Requests.load()
        Inbox.load()
        Voice.init()
        if (store.readAloud) speaker.wake()
        net.watch { scope.launch { wake.trySend(true); probe() } }
        for (f in listOf(speaker.status, speaker.speaking, speaker.reading, speaker.silent, Updates.status)) {
            scope.launch { f.collect { touch() } }
        }
        scope.launch { Updates.confirm.collect { confirm() } }
        application.registerActivityLifecycleCallbacks(Screens)
        LinkService.checkCut()
        Phone.init()
        touch()
    }

    fun touch() = Mirror.touch()

    /** Android's "install this update?" opens over a page of the app, or waits for one. */
    private fun confirm() {
        val ask = Updates.confirm.value ?: return
        val page = front ?: return
        Updates.confirmOpened(runCatching { page.startActivity(ask) }.isSuccess)
    }

    // --- who needs the link --------------------------------------------------------------------------

    /** Something needs the connection: open it, and keep it until [release]. */
    fun acquire() {
        users.acquire()
        if (loop?.isActive != true) loop = scope.launch { run() } else wake.trySend(false)
    }

    fun release() = users.release()

    /** Nobody came back: close the connection. */
    private fun idle() {
        loop?.cancel()
        loop = null
        socket?.close(1000, null)
        if (link.kind == "connected") link = Link("connecting")
    }

    /** Which activities of the app are started. The main page and the share sheet count alike. */
    private object Screens : Application.ActivityLifecycleCallbacks {
        private var started = 0

        override fun onActivityStarted(activity: Activity) {
            if (activity !is ShareActivity) Notices.seen()
            if (started++ > 0 || visible) return
            visible = true
            acquire()
            probe()
            LinkService.sync()
            Phone.look()
            Updates.checkIfDue()
            touch()
        }

        override fun onActivityStopped(activity: Activity) {
            started = maxOf(0, started - 1)
            if (started > 0 || activity.isChangingConfigurations) return
            visible = false
            Voice.left()
            LinkService.sync()               // while Android still lets the app start one
            release()
            touch()
        }

        override fun onActivityCreated(activity: Activity, state: Bundle?) = Pages.opened(activity)
        override fun onActivityResumed(activity: Activity) {
            front = activity
            confirm()
        }
        override fun onActivityPaused(activity: Activity) {
            if (front === activity) front = null
        }
        override fun onActivitySaveInstanceState(activity: Activity, out: Bundle) = Unit
        override fun onActivityDestroyed(activity: Activity) = Unit
    }

    // --- the connection -------------------------------------------------------------------------------

    /** "Try now". */
    fun retry() {
        if (link.kind !in setOf("connected", "revoked", "unpaired")) link = link.copy(trying = true)
        wake.trySend(true)
    }

    private suspend fun run() {
        var backoff = FIRST_MS
        while (currentCoroutineContext().isActive) {
            val p = paired
            if (p == null) {
                link = Link("unpaired")
                wake.receive()
                continue
            }
            if (link.kind == "revoked") {
                wake.receive()
                continue
            }
            val g = gen
            val lans = withContext(Dispatchers.IO) { net.wifi() }
            val online = lans.isNotEmpty() || withContext(Dispatchers.IO) { net.online() }
            var end: End? = null
            val misses = ArrayList<Miss>()
            var cert = ""
            if (online) {
                link = link.copy(trying = true)
                for (h in tryOrder(p.hosts, lans.map { it.ip to it.prefix }, p.last)) {     // this Wi-Fi first, then VPNs
                    if (g != gen) break         // paired again while looking: never open a socket to the old PC
                    val e = connectOnce(p, h, g, lans)
                    end = e
                    if (e.greeted || e.revoked) break
                    misses += e.miss
                    if (e.cert.isNotEmpty()) cert = e.cert
                }
            }
            if (g != gen) {                     // paired again, or unpaired: start over with what's stored now
                backoff = FIRST_MS
                continue
            }
            if (end?.revoked == true) {
                link = Link("revoked")
                Requests.away()
                continue
            }
            if (end?.greeted == true) {         // it was up: from the top, at once
                backoff = FIRST_MS
                withTimeoutOrNull(RETRY_MS) { wake.receive() }
                continue
            }
            link = link.copy(kind = if (online) Net.round(misses) else "nonet", via = "", host = "", trying = false, cert = cert)
            Requests.away()
            Voice.unreachable()
            if (withTimeoutOrNull(if (online) backoff else SLOW_MS) { wake.receive() } == true) backoff = FIRST_MS
            else backoff = minOf(backoff * 2, if (visible) 15_000L else SLOW_MS)
        }
    }

    private sealed interface Event {
        data class Text(val text: String) : Event
        data class Closed(val code: Int) : Event
        data class Failed(val t: Throwable, val code: Int?) : Event
    }

    private class End(val greeted: Boolean, val revoked: Boolean = false, val miss: Miss = Miss.OTHER, val cert: String = "")

    /** One WebSocket, until it closes: why it ended, and whether the PC said hello first. */
    private suspend fun connectOnce(p: Pc, to: String, g: Int, lans: List<Net.Lan>): End {
        val events = Channel<Event>(Channel.UNLIMITED)
        val req = Request.Builder().url("${p.ws(to)}/v1/ws?proto=$PROTO").header("Authorization", "Bearer ${p.token}").build()
        val ws = net.client(p.fp, net.netOf(to, lans)).newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) { events.trySend(Event.Text(text)) }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                events.trySend(Event.Closed(code))
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { events.trySend(Event.Closed(code)) }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                events.trySend(Event.Failed(t, response?.code))
            }
        })
        socket = ws
        var greeted = false
        try {
            for (e in events) {
                if (g != gen) return End(greeted)       // a message for the PC before
                when (e) {
                    is Event.Text -> when (val m = Incoming.parse(e.text)) {
                        null -> Unit
                        is Incoming.Hello -> {
                            greeted = true
                            greet(m, p, to)
                        }
                        is Incoming.Revoked -> return End(greeted, revoked = true)
                        else -> handle(m)
                    }
                    is Event.Closed -> return End(greeted, revoked = e.code == 4401)
                    is Event.Failed -> return End(greeted, revoked = e.code == 401, Net.miss(e.t, e.code), Net.got(e.t))
                }
            }
        } finally {
            if (socket === ws) {
                socket = null
                host = null
                val was = connected
                connected = false
                if (was && g == gen) lost()
            }
            ws.cancel()
        }
        return End(greeted)
    }

    /** A working link went. For a few seconds the app says nothing: most come straight back. */
    private fun lost() {
        link = Link("connecting", trying = true, lostAt = now())
        Requests.lost()
        Voice.lost()
        Notices.sync()
        touch()
    }

    /** The network changed, or the app came back from a sleep: is the open link still there? */
    private fun probe() {
        if (!connected || probing?.isActive == true) return
        val ws = socket ?: return
        send(Outgoing.ping("probe"))
        probing = scope.launch {
            delay(PROBE_MS)
            if (socket === ws) ws.cancel()
        }
    }

    fun send(text: String): Boolean = connected && socket?.send(text) == true

    // --- what the PC says ---------------------------------------------------------------------------

    /** The PC said hello on [to]: remember the address that worked and the ones it listens on now. */
    private fun greet(m: Incoming.Hello, p: Pc, to: String) {
        connected = true
        host = to
        probing?.cancel()
        val run = m.state.run
        val again = met || link.lostAt > 0
        val restarted = again && run.isNotEmpty() && store.run.isNotEmpty() && run != store.run
        link = Link("connected", via = pathOf(to, m.via[to].orEmpty()), host = to, restarted = restarted, phones = m.phones)
        met = true
        val saved = p.copy(hosts = mergeHosts(p.hosts, m.addrs, to), last = to, name = m.pc.ifBlank { p.name })
        if (saved != p) keep(saved)
        pending.clear()                         // sent on a link that is gone: the PC's state says what took
        setIds.clear()
        store.run = run
        setState(m.state)
        Inbox.hello(m.inboxLast)
        Requests.hello()
        Questions.hello()
        LinkService.sync()
        touch()
    }

    private fun handle(m: Incoming) {
        when (m) {
            is Incoming.State -> setState(m.state)
            is Incoming.Ack -> ack(m)
            is Incoming.Reply -> Requests.reply(m)
            is Incoming.Finished -> Requests.finished(m.id, m.fate)
            is Incoming.Status -> Requests.status(m)
            is Incoming.Ended -> Requests.ended(m.id)
            is Incoming.Lost -> Requests.gone(m.id)
            is Incoming.Busy -> if (!Voice.busy(m.id, m.owner)) Requests.busy(m.id, m.owner)
            is Incoming.Limit -> Voice.limit(m.id, m.text)
            is Incoming.Inbox -> Inbox.add(m.item)
            is Incoming.Error -> if (!setRefused(m.id, m.error)) {
                if (!Requests.refused(m.id, m.error)) Mirror.note("error", m.error)
            }
            is Incoming.Pong -> probing?.cancel()
            is Incoming.Hello, is Incoming.Revoked -> Unit
        }
        touch()
    }

    private fun ack(m: Incoming.Ack) {
        if (m.id in setIds) {
            if (!m.ok) setRefused(m.id, m.status.removePrefix("error: "))
            else setIds.remove(m.id)?.let { name ->
                // No change, so no new state: what was asked for is what it already was.
                if (name !in setIds.values && pending[name] == setting(name)) pending.remove(name)
            }
            return
        }
        if (Questions.ack(m) || Requests.forgot(m) || Voice.ack(m)) return
        Requests.ack(m)
    }

    private fun setState(s: AurenState) {
        val before = pc
        pc = s
        // The way here takes a moment, never the same one: only a real difference moves the PC's times.
        val off = if (s.now > 0) s.now - now() / 1000.0 else null
        if (off == null || abs((skew ?: 1e9) - off) > 2) skew = off
        pending.entries.removeAll { (name, v) -> setting(name) == v }
        Voice.state(before, s)
        Requests.state(before, s)
        Questions.state(before, s)
        if (s.version != before.version || s.voiceName != before.voiceName || s.mode != before.mode || s.mascot != before.mascot ||
            s.proto != before.proto || s.effort != before.effort || s.codexEffort != before.codexEffort || s.safety != before.safety) {
            store.state = Mirror.keep(s)
        }
        touch()
    }

    // --- the PC's settings ----------------------------------------------------------------------------

    private fun setting(name: String): String? =
        if (name == "voice") Voices.byName(pc.voiceName)?.name else pc.setting(name)

    /**
     * Change a setting on the PC: the "voice" Auren speaks in, who answers ("brain") and how hard it thinks
     * ("effort" for Claude, "codex-effort"). Pending until a state carries it.
     */
    fun set(name: String, value: String): Boolean {
        refusals.remove(name)
        touch()
        if (value == setting(name) && name !in pending) return true
        val id = newId()
        val msg = if (name == "voice") Outgoing.voiceSet(id, value) else Outgoing.setting(id, name, value)
        if (!send(msg)) {
            refusals[name] = "offline"
            return false
        }
        setIds[id] = name
        pending[name] = value
        return true
    }

    private fun setRefused(id: String, why: String): Boolean {
        val name = setIds.remove(id) ?: return false
        if (name !in setIds.values) pending.remove(name)      // a later pick of the same setting may still be on its way
        refusals[name] = why
        return true
    }

    // --- the pairing ----------------------------------------------------------------------------------

    private fun keep(p: Pc) {
        store.pc = p
        paired = p
    }

    /** Take [p] as this phone's PC. Everything that belonged to the one before goes. */
    fun paired(p: Pc) {
        reset(same = p.fp == paired?.fp)
        keep(p)
        link = Link("connecting")
        wake.trySend(true)
        touch()
    }

    /** Forget the PC on this phone. */
    fun unpaired() {
        store.pc = null
        paired = null
        reset(same = false)
        link = Link("unpaired")
        wake.trySend(true)
        LinkService.sync()
        touch()
    }

    /** [same]: it's the same PC again, whose conversation stays readable here. */
    private fun reset(same: Boolean) {
        gen++
        met = false
        socket?.cancel()
        socket = null
        host = null
        connected = false
        pending.clear()
        refusals.clear()
        setIds.clear()
        Voice.reset()
        Questions.reset()
        Requests.reset(same)
        Inbox.reset()
        pc = AurenState()
        skew = null
        store.run = ""
        store.state = ""
    }

    private const val GRACE_MS = 4_000L                // a quick app switch keeps the link
    private const val FIRST_MS = 1_000L
    private const val RETRY_MS = 300L
    private const val SLOW_MS = 60_000L
    private const val PROBE_MS = 4_000L
}
