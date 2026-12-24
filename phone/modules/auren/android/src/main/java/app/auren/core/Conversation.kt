package app.auren.core

/**
 * Hands-free as a live conversation: after Auren's reply to a turn, the phone opens the microphone for the
 * next one by itself. Plain Kotlin, so the decision is unit tested off the device; Remote holds the state.
 */
data class Between(
    val on: Boolean,                 // conversation mode is on
    val connected: Boolean,
    val talkOpen: Boolean,           // a listen is open on this phone: never two at once
    val replyPending: Boolean,       // a turn of this phone's is still being heard or answered
    val speaking: Boolean,           // this phone is reading a reply aloud: the mic would hear it
    val state: AurenState,
    val muted: Boolean = false,
    val question: Boolean = false,   // a question waits for a Yes or No on the screen (not put off with Later)
)

/**
 * Whether the next hands-free listen should start now (after a short pause, checked again). Only when the
 * last turn is over everywhere: its reply came, the phone has finished reading it, and the PC is idle with
 * nobody's turn open (not busy at the desk). Never while muted, nor while a question is on the screen: only
 * the Yes button approves, so there is nothing to say to it.
 */
fun listenNext(b: Between): Boolean =
    b.on && b.connected && !b.talkOpen && !b.replyPending && !b.speaking && !b.muted && !b.question &&
        b.state.state == "idle" && b.state.origin == null && !b.state.active && !b.state.busyAtDesk

/** The details the PC gives a listen that ended without words: hands-free went quiet, or a tap too short. */
val QUIET_ENDS = setOf("heard nothing", "key tap ignored")

/** The PC ended a listen having heard nothing (hands-free gives up after 12 s of silence). */
fun heardNothing(before: AurenState, now: AurenState): Boolean =
    before.state == "listening" && now.state == "idle" && now.detail in QUIET_ENDS

/**
 * Someone at the desk started a turn: the conversation ends rather than open this phone's microphone again
 * once the desk is done (whoever is at the PC now has it).
 */
fun deskTookOver(before: AurenState, now: AurenState): Boolean = now.busyAtDesk && !before.busyAtDesk

/** How long conversation mode waits, once the turn is over, before it opens the microphone again. */
const val LISTEN_PAUSE_MS = 400L
