package app.auren.core

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The app's side of the engine. It reads [Mirror]'s picture, hears what changes in it, and asks for things.
 * Everything here runs on the main thread, where the engine lives; JSON goes across as text.
 */
class AurenModule : Module() {
    private val send: (String, String) -> Unit = { name, json -> sendEvent(name, mapOf("json" to json)) }

    override fun definition() = ModuleDefinition {
        Name("Auren")
        Events("change", "lines", "level", "note", "draft", "key")

        OnCreate { Mirror.onEvent = send }
        OnDestroy { if (Mirror.onEvent === send) Mirror.onEvent = null }

        // Before the first frame: the last picture, and what the app itself remembers.
        Function("snapshot") { Mirror.whole }
        Function("notes") { Phone.notesJson().toString() }
        Function("remember") { key: String, value: String -> Phone.note(key, value) }

        // --- requests
        AsyncFunction("lines") { before: String?, n: Int -> Requests.page(before, n).toString() }.runOnQueue(Queues.MAIN)
        AsyncFunction("ask") { text: String -> Requests.ask(text).toString() }.runOnQueue(Queues.MAIN)
        AsyncFunction("act") { id: String, what: String -> Requests.act(id, what).toString() }.runOnQueue(Queues.MAIN)
        AsyncFunction("stop") { id: String -> Requests.stop(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("startFresh") { on: Boolean -> if (on) Requests.startFresh() else Requests.cancelFresh() }.runOnQueue(Queues.MAIN)
        AsyncFunction("history") { days: Int -> Requests.history(days) }.runOnQueue(Queues.MAIN)
        AsyncFunction("clearHistory") { -> Requests.clearHistory() }.runOnQueue(Queues.MAIN)

        // --- the question
        AsyncFunction("answer") { ask: String, yes: Boolean -> Questions.answer(ask, yes) }.runOnQueue(Queues.MAIN)
        AsyncFunction("later") { ask: String, on: Boolean -> Questions.later(ask, on) }.runOnQueue(Queues.MAIN)
        AsyncFunction("checkAnswer") { -> Questions.check() }.runOnQueue(Queues.MAIN)

        // --- voice
        AsyncFunction("talk") { mode: String -> Voice.start(mode) }.runOnQueue(Queues.MAIN)
        AsyncFunction("lockTalk") { -> Voice.lock() }.runOnQueue(Queues.MAIN)
        AsyncFunction("sendTalk") { draft: Boolean -> Voice.send(draft) }.runOnQueue(Queues.MAIN)
        AsyncFunction("dropTalk") { why: String -> Voice.drop(why) }.runOnQueue(Queues.MAIN)
        AsyncFunction("hands") { on: Boolean -> if (on) Voice.begin() else { Voice.end(""); "ok" } }.runOnQueue(Queues.MAIN)
        AsyncFunction("handsSeen") { -> Voice.seen() }.runOnQueue(Queues.MAIN)
        AsyncFunction("mute") { on: Boolean -> Voice.mute(on) }.runOnQueue(Queues.MAIN)
        AsyncFunction("talkNow") { -> Voice.talkNow() }.runOnQueue(Queues.MAIN)
        AsyncFunction("read") { id: String, text: String -> Voice.read(id, text) }.runOnQueue(Queues.MAIN)
        AsyncFunction("sample") { voice: String, text: String -> Voice.read("sample:$voice", text, voice) }.runOnQueue(Queues.MAIN)
        AsyncFunction("reading") { what: String ->
            when (what) {
                "pause" -> Voice.pause()
                "resume" -> Voice.resume()
                else -> Voice.stopReading()
            }
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("voices") { what: String ->
            when (what) {
                "get" -> Remote.speaker.prepare()
                "cancel" -> Remote.speaker.cancelDownload()
                "remove" -> Remote.speaker.remove()
            }
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("buzz") { cue: String -> Cue.values().firstOrNull { it.name == cue }?.let { Remote.feel.play(it) } }.runOnQueue(Queues.MAIN)

        // --- the PC
        AsyncFunction("retry") { -> Remote.retry() }.runOnQueue(Queues.MAIN)
        AsyncFunction("set") { name: String, value: String -> Remote.set(name, value) }.runOnQueue(Queues.MAIN)
        AsyncFunction("readPairing") { text: String -> Pairer.read(text).toString() }.runOnQueue(Queues.MAIN)
        AsyncFunction("pair") { text: String -> Pairer.start(text) }.runOnQueue(Queues.MAIN)
        AsyncFunction("cancelPairing") { -> Pairer.cancel() }.runOnQueue(Queues.MAIN)
        AsyncFunction("unpair") Coroutine { -> withContext(Dispatchers.Main) { Pairer.unpair() } }

        // --- the inbox
        AsyncFunction("inboxSeen") { id: Long -> Inbox.seen(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("fetchFile") { id: Long -> Inbox.fetch(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("cancelFile") { id: Long -> Inbox.cancel(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("openItem") Coroutine { id: Long -> withContext(Dispatchers.Main) { Inbox.open(id) } }
        AsyncFunction("keepFile") Coroutine { id: Long -> withContext(Dispatchers.Main) { Inbox.keep(id) } }
        AsyncFunction("shareItems") Coroutine { ids: List<Long> -> withContext(Dispatchers.Main) { Inbox.share(ids) } }
        AsyncFunction("removeItems") { ids: List<Long> -> Inbox.remove(ids) }.runOnQueue(Queues.MAIN)
        AsyncFunction("clearDownloads") { -> Inbox.clearDownloads() }.runOnQueue(Queues.MAIN)

        // --- this phone
        AsyncFunction("prefer") { name: String, on: Boolean ->
            if (name == "readAloud") {
                Remote.store.readAloud = on
                if (on) Remote.speaker.wake() else Voice.stopReading()
            } else if (name in Store.PREFS) Remote.store.turn(name, on)
            LinkService.sync()
            Remote.touch()
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("typing") { on: Boolean -> Pages.typing = on }.runOnQueue(Queues.MAIN)
        AsyncFunction("look") { -> Phone.look() }.runOnQueue(Queues.MAIN)
        AsyncFunction("cutSeen") { -> LinkService.cutSeen() }.runOnQueue(Queues.MAIN)
        AsyncFunction("went") { n: Double -> Door.went(n.toLong()) }.runOnQueue(Queues.MAIN)
        AsyncFunction("wantTalk") { on: Boolean -> Voice.want(on) }.runOnQueue(Queues.MAIN)
        AsyncFunction("browse") { url: String -> Phone.browse(url) }.runOnQueue(Queues.MAIN)
        AsyncFunction("copy") { text: String, secret: Boolean -> Phone.copy(text, secret) }.runOnQueue(Queues.MAIN)
        AsyncFunction("paste") { -> Phone.paste() }.runOnQueue(Queues.MAIN)
        AsyncFunction("shareText") { text: String -> Phone.shareText(text) }.runOnQueue(Queues.MAIN)
        AsyncFunction("openApp") { id: String -> Phone.openApp(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("settings") { page: String -> Phone.settings(page) }.runOnQueue(Queues.MAIN)
        AsyncFunction("addTile") { -> Phone.addTile() }.runOnQueue(Queues.MAIN)

        // --- updates and the share sheet
        AsyncFunction("checkUpdate") { -> Updates.check() }.runOnQueue(Queues.MAIN)
        AsyncFunction("update") { -> Updates.want() }.runOnQueue(Queues.MAIN)
        AsyncFunction("cancelUpdate") { -> Updates.cancel() }.runOnQueue(Queues.MAIN)
        AsyncFunction("sendShare") { to: String, note: String, words: String -> Sharing.send(to, note, words) }.runOnQueue(Queues.MAIN)
        AsyncFunction("cancelShare") { -> Sharing.cancel() }.runOnQueue(Queues.MAIN)
        AsyncFunction("closeShare") { then: String ->
            Sharing.close()
            if (then == "pair") Door.go("pair") else if (then.isNotEmpty()) Door.go("now", then)
            val page = Remote.front as? ShareActivity
            if (then.isNotEmpty()) page?.packageManager?.getLaunchIntentForPackage(page.packageName)?.let(page::startActivity)
            page?.finish()
        }.runOnQueue(Queues.MAIN)
    }
}
