/** Every sentence that depends on what happened, in one place and without React, so it can be tested. */
import type { Ask, Hands, Line, Link, Pc, Question, Step, Talk } from './engine';

export const two = (n: number) => String(n).padStart(2, '0');
/** 0:38, 12:05 or 1:02:03. */
export function span(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
export function clock(at: number): string {
  const d = new Date(at);
  return `${d.getHours()}:${two(d.getMinutes())}`;
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function day(at: number, now: number): string {
  const a = new Date(at);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const gone = Math.round((midnight(new Date(now)) - midnight(a)) / 86_400_000);
  if (gone <= 0) return 'Today';
  if (gone === 1) return 'Yesterday';
  if (gone < 7) return DAYS[a.getDay()];
  const text = `${a.getDate()} ${MONTHS[a.getMonth()]}`;
  return a.getFullYear() === new Date(now).getFullYear() ? text : `${text} ${a.getFullYear()}`;
}
export function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const sentence = (s: string) => {
  const t = s.trim().replace(/[….\s]+$/, '');
  return t && t[0].toUpperCase() + t.slice(1);
};
const stop = (s: string) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);

// --- the connection ---------------------------------------------------------------------------------------------

/** The PC says what protocol it speaks. Before 2 it can't say how a request ended or take a stop by its id. */
export const older = (link: Link) => link.kind === 'connected' && link.proto < 2;
export const VIA: Record<string, string> = { wifi: 'Wi-Fi', lan: 'Wi-Fi', tailscale: 'Tailscale', netbird: 'NetBird', vpn: 'VPN' };
export const via = (link: Link) => VIA[link.via.toLowerCase()] ?? link.via;

export type Wire = { dot: 'full' | 'half' | 'hollow'; label: string; long: string; more: string; tone: 'plain' | 'warn' | 'bad' };
/** The connection in words. A drop says nothing for three seconds, so a short one never flickers. */
export function wire(link: Link, name: string, now: number): Wire {
  const fresh = link.lostAt !== null && now - link.lostAt < 3000;
  switch (link.kind) {
    case 'connected':
      return { dot: 'full', label: name, long: via(link) ? `${name}, ${via(link)}` : name, more: '', tone: 'plain' };
    case 'connecting':
      if (fresh) return { dot: 'full', label: name, long: name, more: '', tone: 'plain' };
      return link.lostAt !== null
        ? { dot: 'hollow', label: 'Reconnecting', long: 'Reconnecting', more: 'Your PC may still be working on it.', tone: 'plain' }
        : { dot: 'half', label: name, long: `Connecting to ${name}`, more: '', tone: 'plain' };
    case 'refused':
      return { dot: 'hollow', label: name, long: `Auren isn't answering on ${name}.`, tone: 'warn',
        more: 'It may be off, phone access may be off, or this phone may have been removed there.' };
    case 'nonet':
      return { dot: 'hollow', label: 'No network', long: 'This phone has no network.', more: 'What you write waits here.', tone: 'warn' };
    case 'identity':
      return { dot: 'hollow', label: name, long: "We couldn't make sure this is your PC.", tone: 'bad',
        more: 'It may be a new install, or another computer. Nothing was sent.' };
    case 'revoked':
      return { dot: 'hollow', label: name, long: `${name} removed this phone.`, more: 'Pair again to keep using it.', tone: 'bad' };
    case 'unpaired':
      return { dot: 'hollow', label: 'Not paired', long: 'Not paired', more: '', tone: 'plain' };
    default:
      return { dot: 'hollow', label: name, long: `Can't reach ${name}.`, tone: 'warn',
        more: 'It may be asleep, on another network, or Auren may not be running.' };
  }
}

// --- what Auren is doing ----------------------------------------------------------------------------------------

export type Mood = 'off' | 'waking' | 'idle' | 'listening' | 'thinking' | 'working' | 'speaking' | 'aloud' | 'asking' | 'done' | 'error' | 'away';
type Now = { link: Link; pc: Pc; own: string; ask: Ask | null; talk: Talk | null; hands: Hands; reading: boolean; line?: Line; now: number };

/** One mood for the desk, the mascot and the strip. The first thing that is true wins. */
export function mood(s: Now): Mood {
  const k = s.link.kind;
  if (k === 'connecting' && (s.link.lostAt === null || s.now - s.link.lostAt >= 3000)) return 'waking';
  if (k !== 'connected' && k !== 'connecting') return 'off';
  if (s.ask && !s.ask.answering) return 'asking';
  if (s.talk && s.talk.state !== 'finishing') return 'listening';
  if (s.hands.on && s.hands.phase === 'listening') return 'listening';
  if (s.reading) return 'speaking';
  const mine = !!s.own;
  switch (s.pc.state) {
    case 'listening': return s.pc.mine ? 'listening' : 'away';
    case 'starting': return 'waking';
    case 'thinking': return mine || s.pc.idle ? 'thinking' : 'away';
    case 'working': return mine ? 'working' : 'away';
    case 'speaking': return 'aloud';
  }
  if (mine) return 'thinking';
  const l = s.line;
  if (l && l.endAt && s.now - l.endAt < 6000) {
    if (l.how === 'done' || l.how === 'replied') return 'done';
    if (l.how === 'failed') return 'error';
  }
  return 'idle';
}

/** The state in a few words, for the strip over a folder and for screen readers. */
export function doing(s: Now): string {
  switch (mood(s)) {
    case 'off': return s.link.kind === 'nonet' ? 'No network' : s.link.kind === 'revoked' ? 'Removed' : 'Out of reach';
    case 'waking': return s.link.lostAt !== null ? 'Reconnecting' : s.pc.state === 'starting' ? 'Starting' : 'Connecting';
    case 'asking': return 'Auren is asking';
    case 'listening': return s.talk?.state === 'starting' ? 'Starting microphone' : 'Listening';
    case 'thinking': return thinking(s.pc, s.now);
    case 'working': return sentence(s.pc.detail || 'Working');
    case 'speaking': return 'Reading aloud';
    case 'aloud': return s.pc.silent ? 'Showing a reply' : 'Speaking on the PC';
    case 'away': return 'Busy';
    case 'done': return 'Done';
    case 'error': return "Didn't finish";
    default: return 'Ready';
  }
}
export function thinking(pc: Pc, now: number): string {
  if (/^switching|^starting fresh/i.test(pc.detail)) return sentence(pc.detail);
  const s = pc.since ? (now - pc.since) / 1000 : 0;
  return s >= 20 ? `Still thinking, ${span(s)}` : 'Thinking';
}
/** Who has Auren while this phone doesn't. */
export function busy(pc: Pc): { title: string; desk: boolean } {
  if (pc.origin.startsWith('phone')) return { title: 'Another phone is using Auren.', desk: false };
  if (pc.origin) return { title: 'Busy at the desk', desk: true };
  return { title: 'Auren is busy.', desk: false };
}
export const HANDS: Record<Hands['phase'], string> = {
  link: 'Connecting', starting: 'Starting microphone', listening: 'Listening', finishing: 'Finishing your words', limit: 'Two minutes is the limit',
  speaking: 'Reading aloud', muted: 'Muted', question: 'Question waiting', working: 'Thinking', next: 'Your turn',
};
export function handsEnded(why: Hands['ended'], pc: string): { text: string; again: boolean; battery?: boolean } | null {
  switch (why) {
    case '': return null;
    case 'quiet': return { text: 'Hands-free ended: it was quiet for 12 seconds.', again: true };
    case 'desk': return { text: 'Hands-free ended: someone is using Auren at the desk.', again: false };
    case 'link': return { text: `Hands-free ended: lost ${pc}.`, again: false };
    case 'muted': return { text: 'Muted for 2 minutes, so hands-free ended.', again: true };
    case 'call': return { text: 'Hands-free ended for a call.', again: true };
    case 'mic': return { text: 'Hands-free ended: another app is using the microphone.', again: true };
    case 'android': return { text: 'Android stopped hands-free in the background.', again: true, battery: true };
    default: return { text: 'Hands-free ended: something went wrong.', again: true };
  }
}

// --- one request ------------------------------------------------------------------------------------------------

export const stepWords = (s: Step) => sentence(s.how === 'done' && s.did ? s.did : s.doing || s.did);
/** How long after the request began a step arrived. */
export const stepTime = (s: Step, line: Line) => (s.at > line.at ? `+${span((s.at - line.at) / 1000)}` : '');

export const RAN = 'Some steps may already be done. Check before repeating.';
export type Act = 'again' | 'anyway' | 'edit' | 'reask' | 'wait' | 'now' | 'delete' | 'check';
export const ACT: Record<Act, string> = {
  again: 'Send again', anyway: 'Send again anyway', edit: 'Edit', reask: 'Ask again', wait: 'Send when back', now: 'Send now',
  delete: 'Delete', check: 'Check again',
};
export type End = {
  title: string; more: string; tone: 'plain' | 'good' | 'warn' | 'bad'; acts: Act[];
  /** The end of the line: alive, filled, empty, crossed, unsure or red. */
  node: 'live' | 'solid' | 'hollow' | 'cross' | 'dashed' | 'red'; live: boolean;
};
export function end(l: Line, s: { pc: string; connected: boolean; now: number; stopAt?: number; asking?: boolean }): End {
  const e = (title: string, more = '', tone: End['tone'] = 'plain', node: End['node'] = 'hollow', acts: Act[] = [], live = false): End =>
    ({ title, more, tone, acts, node, live });
  // A PC that can't tell may have begun, so only a plain "no" makes sending it again safe.
  const ran = l.began !== false;
  const again: Act[] = [ran ? 'anyway' : 'again', 'edit'];
  const steps = l.steps.length ? 'Earlier steps stay done.' : '';
  switch (l.how) {
    case 'away': return e('Not sent.', `${s.pc} is out of reach.`, 'warn', 'dashed', ['wait', 'edit', 'delete']);
    case 'waiting': return e(s.asking ? 'Sends after the question.' : s.connected ? 'Sends when Auren is free.' : `Sends when ${s.pc} is back.`, '', 'plain', 'dashed', ['edit', 'delete']);
    case 'still': return e('Still want this sent?', '', 'plain', 'dashed', s.connected ? ['now', 'edit', 'delete'] : ['wait', 'edit', 'delete']);
    case 'notsent': return e('Not sent.', stop(sentence(l.why)), 'bad', 'red', ['again', 'edit']);
    case 'busy': return e('Not sent.', `${s.pc} is busy with something else.`, 'bad', 'cross', ['again', 'edit']);
    case 'sending': return e('Sending', '', 'plain', 'hollow', [], true);
    case 'sent': return e(`On ${s.pc}`, '', 'plain', 'live', [], true);
    case 'checking': return e(`Checking whether ${s.pc} got this`, '', 'plain', 'dashed', [], true);
    case 'stopping': return s.stopAt && s.now - s.stopAt >= 5000
      ? e("Couldn't confirm it stopped.", '', 'warn', 'dashed', ['check'], true)
      : e('Stopping', '', 'plain', 'live', [], true);
    case 'done': return e(l.reply ? '' : 'Done.', '', 'good', 'solid');
    case 'replied': case 'ended': return e('', '', 'plain', 'solid');
    case 'asked': return s.asking ? e('Waiting for your answer', '', 'plain', 'live', [], true) : e('', '', 'plain', 'hollow');
    case 'failed': return e(l.asks.at(-1)?.how === 'yes' ? 'You said yes, but it failed.' : "That didn't finish.",
      [stop(sentence(l.why)), ran ? RAN : ''].filter(Boolean).join(' '), 'bad', 'red', again);
    case 'stopped': return e('Stopped.', ran ? RAN : '', 'plain', 'hollow', again);
    case 'nothing': return e("Didn't hear anything.");
    case 'no': return e("You said no, so this wasn't done.", steps);
    case 'late': return e("Time ran out. This wasn't done.", steps, 'warn', 'hollow', ['reask']);
    // An older PC doesn't say why, so this claims no more than that it closed.
    case 'gone': return e(`That question was closed on ${s.pc}.`, 'Check there to see if it was done.', 'warn', 'dashed', ['edit']);
    case 'answeredDesk': return e(/phone/i.test(l.why) ? 'Answered on another phone.' : 'Answered at the desk.');
    case 'unsure': return e(`We couldn't tell if ${s.pc} got this.`, 'Check before sending again.', 'warn', 'dashed', ['anyway', 'edit']);
    case 'lost': return e('The reply was lost.', 'It may have run, so check before you repeat it.', 'warn', 'dashed', ['anyway', 'edit']);
    case 'unanswered': return e("Auren didn't take that as an answer.", 'Press Yes or No on the question.', 'warn', 'hollow');
  }
}
export function askEnd(how: string, by = 'me'): string {
  if ((how === 'yes' || how === 'no') && by && by !== 'me') return by === 'phone' ? 'Answered on another phone' : 'Answered at the desk';
  switch (how) {
    case 'yes': return 'You said yes';
    case 'no': return 'You said no';
    case 'late': return 'Time ran out';
    case 'gone': return 'The question closed';
    case '': return 'Auren asked';
    default: return 'Answered at the desk';
  }
}

// --- a question -------------------------------------------------------------------------------------------------

/** The time left, or that an older PC's clock can't be trusted to say. */
export function left(ask: Ask, now: number, old: boolean): { text: string; low: boolean; over: boolean } {
  if (ask.until === null) return { text: 'Time left unknown', low: false, over: false };
  const s = Math.ceil((ask.until - now) / 1000);
  if (old && (s > 600 || s < -30)) return { text: 'Time left unknown', low: false, over: false };
  if (old && s > 60) return { text: `About ${Math.round(s / 60)} min left`, low: false, over: false };
  return { text: `${span(Math.max(0, s))} left`, low: s <= 60, over: s <= 0 };
}
export const SAFETY: Record<string, { name: string; more: string }> = {
  ask: { name: 'Ask first', more: 'Auren asks before anything that sends, deletes, pays or changes your system.' },
  task: { name: 'Once per task', more: 'One yes covers the same kind of action until the task is done.' },
  free: { name: 'Auto', more: 'Auren goes ahead, and still asks before the riskiest things.' },
  never: { name: 'Full access', more: 'Auren never asks. It does what you say straight away.' },
};
/** A question names who gets the message, unless the PC's own words already do. */
export const recipient = (q: Question) => [q.to && `To ${q.to}`, q.app && `in ${q.app}`].filter(Boolean).join(' ');

/** Why Talk or hands-free didn't start. */
export function noTalk(why: string, pc: string): string {
  switch (why) {
    case 'offline': return `Can't reach ${pc}. You can write it and send it later.`;
    case 'busy': return 'Auren is busy with something else.';
    case 'mine': return 'Auren is still on your last request.';
    case 'question': return 'Answer the question first.';
    case 'call': return "You're in a call.";
    case 'mic': return 'Another app is using the microphone.';
    default: return '';
  }
}
export function held(why: string, n: number): string {
  switch (why) {
    case 'long': return `${(n - 4000).toLocaleString('en-US')} too many. Shorten it to send.`;
    case 'question': return 'It goes out after the question.';
    case 'bare': return 'Read this first, then answer.';
    case 'mine': return 'You can send this when Auren finishes.';
    case 'unpaired': return 'Pair this phone with your PC first.';
    default: return '';
  }
}
export function note(kind: string, text: string, pc: string): string {
  switch (kind) {
    case 'error': return stop(sentence(text)) || 'Something went wrong.';
    case 'closed': return "That question isn't open any more.";
    case 'short': return 'Hold a little longer, or tap to lock.';
    case 'left': return 'Cancelled because you left Auren.';
    case 'call': return 'Cancelled for a call.';
    case 'question': return 'Auren is asking something, so the recording was dropped.';
    case 'mic': return 'Another app is using the microphone.';
    case 'nothing': return "Didn't hear anything.";
    case 'busy': return /phone/i.test(text) ? 'Another phone is using Auren.' : 'Auren is busy with something else.';
    case 'lost': return "Those words didn't make it. Say it again.";
    case 'dropped': return 'Cancelled';
    case 'headset': return `Using ${text}`;
    case 'talk': return noTalk(text, pc);
    default: return '';
  }
}
export const mascotLine = (who: string, pc: string, theirs: boolean) => (theirs ? `${who}, picked on ${pc}.` : `${who}. Shown on this phone.`);
