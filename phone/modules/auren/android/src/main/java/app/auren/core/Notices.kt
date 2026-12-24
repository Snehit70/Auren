package app.auren.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.text.format.DateFormat
import java.util.Date

/**
 * What Auren says while the app isn't on screen: a question that waits, a reply that came, a file that landed.
 * Every one of them goes away as soon as it's no longer true, whoever settled it. There is no Yes in any of
 * them: that takes reading the question, in the app.
 */
object Notices {
    const val HANDS = "handsfree"
    const val LINK = "link"
    private const val QUESTIONS = "questions"
    private const val REPLIES = "replies"
    private const val INBOX = "inbox"
    private const val QUESTION_ID = 1
    private const val REPLY_ID = 2
    private const val SUMMARY_ID = 3
    private val r get() = Remote
    private val nm by lazy { r.app.getSystemService(NotificationManager::class.java) }
    private var made = false
    private var asked = ""                               // the question the notification is about
    private val landed = LinkedHashSet<Long>()           // the inbox items with a notification of their own

    fun channels() {
        if (made) return
        made = true
        fun one(id: String, name: String, about: String, level: Int, quiet: Boolean = false) =
            NotificationChannel(id, name, level).apply {
                description = about
                if (quiet) setShowBadge(false)
            }
        nm.createNotificationChannels(listOf(
            one(QUESTIONS, "Questions", "Auren needs a Yes or No before it goes on.", NotificationManager.IMPORTANCE_HIGH),
            one(REPLIES, "Replies", "A request finished while the app was closed.", NotificationManager.IMPORTANCE_DEFAULT),
            one(INBOX, "Inbox", "Your PC sent something to this phone.", NotificationManager.IMPORTANCE_LOW),
            one(HANDS, "Hands-free", "Shown while Auren listens hands-free.", NotificationManager.IMPORTANCE_LOW, quiet = true),
            one(LINK, "Connection", "Shown while Auren stays connected with the app closed.", NotificationManager.IMPORTANCE_LOW, quiet = true),
        ))
    }

    private fun build(channel: String, title: String, text: String, open: PendingIntent): Notification.Builder {
        channels()
        return Notification.Builder(r.app, channel).setSmallIcon(R.drawable.ic_tile).setContentTitle(title).setContentText(text)
            .setContentIntent(open).setAutoCancel(true).setShowWhen(true)
    }

    /** What a locked screen shows: the words themselves only when the user said so. */
    private fun Notification.Builder.lock(title: String): Notification.Builder {
        if (r.store.on(Store.LOCK_TEXT)) return setVisibility(Notification.VISIBILITY_PUBLIC)
        val short = Notification.Builder(r.app, REPLIES).setSmallIcon(R.drawable.ic_tile).setContentTitle(title)
        return setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(short.build())
    }

    fun action(label: String, i: PendingIntent): Notification.Action =
        Notification.Action.Builder(Icon.createWithResource(r.app, R.drawable.ic_tile), label, i).build()

    private fun tell(what: String, extra: String, code: Int): PendingIntent = PendingIntent.getBroadcast(r.app, code,
        Intent(r.app, NoticeReceiver::class.java).setAction(what).putExtra(NoticeReceiver.WHAT, extra),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun post(id: Int, n: Notification, tag: String? = null) {
        runCatching { nm.notify(tag, id, n) }           // refused without the permission: then there is nothing to show
    }

    // --- a question ---------------------------------------------------------------------------------------

    fun asked() {
        val q = Questions.open ?: return
        if (r.visible || !r.store.on(Store.QUESTIONS) || q.ask == asked) return
        val until = Mirror.phoneTime(q.until)
        val pc = r.paired?.name ?: "Your PC"
        val text = if (until > r.now()) "$pc, until ${DateFormat.getTimeFormat(r.app).format(Date(until))}" else pc
        val b = build(QUESTIONS, "Auren needs your answer", text, Door.pending(r.app, "ask", q.ask, 1))
            .setCategory(Notification.CATEGORY_REMINDER)
            .addAction(action("No", tell(NoticeReceiver.NO, q.ask, 1)))
            .addAction(action("Review", Door.pending(r.app, "ask", q.ask, 1)))
            .lock("Auren needs your answer")
        if (until > r.now()) b.setTimeoutAfter(until - r.now())
        asked = q.ask
        post(QUESTION_ID, b.build())
    }

    /** Runs with every change: a question that's settled, or being answered, has no notification. */
    fun sync() {
        if (asked.isEmpty()) return
        if (Questions.open?.ask == asked && Questions.sent?.ask != asked) return
        asked = ""
        nm.cancel(QUESTION_ID)
    }

    // --- a reply ------------------------------------------------------------------------------------------

    /** The request [e] is over, with the app closed. */
    fun replied(e: Entry?) {
        if (e == null || r.visible || Voice.hands || e.source == "desk" || !r.store.on(Store.REPLIES)) return
        val failed = e.how == "failed"
        val text = when {
            failed -> e.why.ifBlank { "Open Auren to see what happened." }
            e.how == "done" || e.how == "replied" -> e.reply.ifBlank { "Done." }
            else -> return                              // asked has its own; stopped and nothing were the user's doing
        }
        val b = build(REPLIES, if (failed) "That didn't finish" else e.text.ifBlank { "Auren" }, text, Door.pending(r.app, "now", e.id, 2))
            .setStyle(Notification.BigTextStyle().bigText(text)).lock("Auren has a reply")
        if (e.reply.isNotBlank()) b.addAction(action("Copy", tell(NoticeReceiver.COPY, e.id, 2)))
        post(REPLY_ID, b.build())
    }

    // --- the inbox ----------------------------------------------------------------------------------------

    fun arrived(item: InboxItem) {
        if (r.visible || !r.store.on(Store.INBOX) || item.id <= r.store.inboxSeen) return
        val pc = r.paired?.name ?: "Your PC"
        val what = item.file?.name ?: item.title.ifBlank { if (item.kind == "link") "a link" else "a note" }
        val open = Door.pending(r.app, "inbox", item.id.toString(), item.id.toInt())
        val b = build(INBOX, "$pc sent $what", item.text.ifBlank { item.url }, open).setGroup(INBOX)
            .lock("Auren sent something to this phone")
        landed += item.id
        post(item.id.toInt(), b.build(), INBOX)
        if (landed.size > 1) post(SUMMARY_ID, build(INBOX, "$pc sent ${landed.size} things", "Open the inbox",
            Door.pending(r.app, "inbox", "", 3)).setGroup(INBOX).setGroupSummary(true).lock("Auren sent something to this phone").build())
    }

    fun inboxSeen() {
        for (id in landed) nm.cancel(INBOX, id.toInt())
        if (landed.isNotEmpty()) nm.cancel(SUMMARY_ID)
        landed.clear()
    }

    /** The app is on screen: it shows these itself. Inbox items stay until the inbox was looked at. */
    fun seen() {
        asked = ""
        nm.cancel(QUESTION_ID)
        nm.cancel(REPLY_ID)
    }

    fun copied(id: String) {
        Requests.find(id)?.let { Phone.copy(it.reply) }
        nm.cancel(REPLY_ID)
    }

    /** "No" from the notification: it names the question it was about, so it can't land on another one. */
    fun no(ask: String) {
        val said = Questions.answer(ask, false)
        asked = ""
        nm.cancel(QUESTION_ID)
        // Android may have stopped the app since: then nothing went out, and saying nothing would read as "done".
        if (said == "offline" || (said == "closed" && !r.connected)) post(QUESTION_ID,
            build(QUESTIONS, "Your No wasn't sent", "Open Auren to answer.", Door.pending(r.app, "ask", ask, 1)).build())
    }
}

class NoticeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val what = intent.getStringExtra(WHAT).orEmpty()
        when (intent.action) {
            NO -> Notices.no(what)
            COPY -> Notices.copied(what)
        }
    }

    companion object {
        const val NO = "app.auren.core.NO"
        const val COPY = "app.auren.core.COPY"
        const val WHAT = "what"
    }
}
