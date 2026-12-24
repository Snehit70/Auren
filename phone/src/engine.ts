/**
 * The Kotlin engine, as the screens see it. The engine owns the truth: the connection, the microphone, the reader,
 * what was said and what is downloaded. It sends what changed; nothing here guesses.
 */
import { requireNativeModule } from 'expo-modules-core';

export type LinkKind = 'unpaired' | 'connecting' | 'connected' | 'unreachable' | 'refused' | 'identity' | 'nonet' | 'revoked';
export type Link = {
  kind: LinkKind; via: string; host: string; trying: boolean; lostAt: number | null; cert: string;
  restarted: boolean; proto: number; phones: number;
};
export type StepHow = 'running' | 'done' | 'failed' | 'asked';
export type Step = { tool: string; doing: string; did: string; at: number; s: number; how: StepHow };
export type Pc = {
  state: string; detail: string; since: number; origin: string; request: string; mine: boolean; transcript: string;
  reply: string; tool: string; silent: boolean; remind: boolean; steps: Step[]; brain: string; mode: string; effort: string;
  codexEffort: string; codexModel: string; safety: string; voice: boolean; voiceName: string; mascot: string; version: string;
  proto: number; idle: boolean;
};
export type Question = { question: string; text: string; to: string; app: string };
export type Ask = {
  ask: string; questions: Question[]; complete: boolean; until: number | null; carries: number; owner: string; aside: boolean;
  answering: { yes: boolean; at: number; status: 'sending' | 'busy' } | null;
};
export type Talk = { id: string; mode: 'hold' | 'locked'; state: string; text: string; since: number };
export type Hands = {
  on: boolean; phase: 'link' | 'starting' | 'listening' | 'finishing' | 'limit' | 'speaking' | 'muted' | 'question' | 'working' | 'next';
  muted: boolean; mutedAt: number; ended: '' | 'quiet' | 'error' | 'desk' | 'link' | 'muted' | 'call' | 'mic' | 'android'; sound: string;
};
export type Voice = {
  status: 'unsupported' | 'missing' | 'downloading' | 'loading' | 'ready' | 'failed'; why?: string; done?: number; total?: number;
  silent: '' | 'loading' | 'none'; unplugged: boolean; reading?: { id: string; from: number; to: number; paused: boolean };
};
export type Prefs = {
  vibration: boolean; sounds: boolean; notifyQuestions: boolean; notifyReplies: boolean; notifyInbox: boolean;
  lockText: boolean; stay: boolean; readAloud: boolean; history: number;
};
export type System = {
  mic: boolean; camera: boolean; notify: boolean; asksNotify: boolean; battery: boolean; saver: boolean; install: boolean; tile: boolean;
  addsTile: boolean; cut: boolean; tailscale: boolean; netbird: boolean; id: string; model: string; android: string;
};
export type Item = {
  id: number; kind: 'text' | 'link' | 'image' | 'file'; title: string; at: number; text?: string; url?: string; request?: string;
  device?: string; file?: { name: string; size: number; mime?: string };
};
export type FileState = { path?: string; done?: number; total?: number; failed?: 'space' | 'gone' | 'stopped' | string };
export type Pairing = {
  step: 'looking' | 'checking' | 'pairing' | 'done' | 'failed'; why: string; text: string; pc: string; cert: string; want: string;
  until: number; first: boolean;
};
export type Update = {
  status: 'unknown' | 'checking' | 'current' | 'available' | 'downloading' | 'installing' | 'failed';
  release: { version: string; size: number; page: string } | null; done: number; why: string; version: string; here: boolean; page: string;
};
export type ShareState = {
  kind: 'text' | 'link' | 'image' | ''; text: string; image: string; step: 'ready' | 'sending' | 'unsure' | 'sent' | 'failed';
  action: string; why: string; reason: string; percent: number; request: string;
};
export type Go = { to: 'talk' | 'type' | 'inbox' | 'now' | 'ask' | 'pair'; id: string; n: number };
export type Paired = { name: string; device: string; fp: string; hosts: string[]; port: number; last: number };

export type Snapshot = {
  paired: Paired | null; link: Link; pc: Pc; own: string; stopping: { id: string; at: number } | null;
  fresh: '' | 'waiting' | 'sending' | 'offline' | 'failed'; ask: Ask | null; talk: Talk | null; hands: Hands; voice: Voice;
  pending: Record<string, unknown>; refused: Record<string, string>; prefs: Prefs; system: System;
  inbox: { items: Item[]; seen: number; resetAt: number }; files: Record<string, FileState>; pairing: Pairing | null;
  update: Update; share: ShareState | null; go: Go | null;
};

export type LineHow =
  | 'away' | 'waiting' | 'still' | 'notsent' | 'busy' | 'sending' | 'sent' | 'checking' | 'stopping' | 'done' | 'replied' | 'ended'
  | 'asked' | 'failed' | 'stopped' | 'nothing' | 'no' | 'late' | 'gone' | 'answeredDesk' | 'unsure' | 'lost' | 'unanswered';
export type LineAsk = { ask: string; question: string; how: string; by?: string; at: number };
export type Line = {
  id: string; at: number; text: string; source: 'typed' | 'voice' | 'handsfree' | 'share' | 'desk'; how: LineHow; why: string;
  reply: string; replyAt: number; endAt: number; began?: boolean; steps: Step[]; run: string; asks: LineAsk[]; files: number[];
  model: string; answers: string; fresh: boolean;
};
export type Note = { kind: string; text?: string };
export type Asked = { id?: string; held?: 'empty' | 'long' | 'unpaired' | 'bare' | 'question' | 'mine' };

/** Everything the screens may ask of the phone. The state gallery stands in for this in CI builds. */
export interface Engine {
  snapshot(): string;
  notes(): string;
  remember(key: string, value: string): void;
  lines(before: string | null, n: number): Promise<string>;
  ask(text: string): Promise<string>;
  act(id: string, what: 'wait' | 'now' | 'delete' | 'check'): Promise<string>;
  stop(id: string): Promise<unknown>;
  startFresh(on: boolean): Promise<unknown>;
  history(days: number): Promise<unknown>;
  clearHistory(): Promise<unknown>;
  answer(ask: string, yes: boolean): Promise<'ok' | 'closed' | 'incomplete' | 'sent' | 'offline'>;
  later(ask: string, on: boolean): Promise<unknown>;
  checkAnswer(): Promise<unknown>;
  talk(mode: 'hold' | 'locked'): Promise<string>;
  lockTalk(): Promise<unknown>;
  sendTalk(draft: boolean): Promise<unknown>;
  dropTalk(why: string): Promise<unknown>;
  hands(on: boolean): Promise<string>;
  handsSeen(): Promise<unknown>;
  mute(on: boolean): Promise<unknown>;
  talkNow(): Promise<string>;
  read(id: string, text: string): Promise<unknown>;
  sample(voice: string, text: string): Promise<unknown>;
  reading(what: 'pause' | 'resume' | 'stop'): Promise<unknown>;
  voices(what: 'get' | 'cancel' | 'remove'): Promise<unknown>;
  buzz(cue: string): Promise<unknown>;
  paste(): Promise<string>;
  retry(): Promise<unknown>;
  set(name: 'voice' | 'brain' | 'effort' | 'codex-effort', value: string): Promise<boolean>;
  readPairing(text: string): Promise<string>;
  pair(text: string): Promise<boolean>;
  cancelPairing(): Promise<unknown>;
  unpair(): Promise<boolean>;
  inboxSeen(id: number): Promise<unknown>;
  fetchFile(id: number): Promise<unknown>;
  cancelFile(id: number): Promise<unknown>;
  openItem(id: number): Promise<string>;
  keepFile(id: number): Promise<string>;
  shareItems(ids: number[]): Promise<unknown>;
  removeItems(ids: number[]): Promise<unknown>;
  clearDownloads(): Promise<unknown>;
  prefer(name: string, on: boolean): Promise<unknown>;
  /** The request field has the cursor, so Enter on a real keyboard sends. */
  typing(on: boolean): Promise<unknown>;
  look(): Promise<unknown>;
  cutSeen(): Promise<unknown>;
  went(n: number): Promise<unknown>;
  wantTalk(on: boolean): Promise<unknown>;
  browse(url: string): Promise<string>;
  copy(text: string, secret: boolean): Promise<unknown>;
  shareText(text: string): Promise<unknown>;
  openApp(id: string): Promise<unknown>;
  settings(page: 'notifications' | 'battery' | 'install' | 'storage' | 'wifi' | 'app'): Promise<unknown>;
  addTile(): Promise<unknown>;
  checkUpdate(): Promise<unknown>;
  update(): Promise<boolean>;
  cancelUpdate(): Promise<unknown>;
  sendShare(action: 'ask' | 'clipboard' | 'open', note: string, words: string): Promise<unknown>;
  cancelShare(): Promise<unknown>;
  /** Then the app opens on that request, or on pairing for "pair". Empty only closes. */
  closeShare(then: string): Promise<unknown>;
  addListener(event: string, listener: (e: { json: string }) => void): { remove(): void };
}

export const native = requireNativeModule('Auren') as unknown as Engine;

/** Swapped for the state gallery's stand-in; everything else always goes through `engine()`. */
let current: Engine = native;
export const engine = () => current;
export const standIn = (e: Engine) => { current = e; };

/** Fire and forget: a call that fails has nothing to show, because the engine reports its own state. */
export const tell = (p: Promise<unknown>) => { p.catch(e => console.warn('auren', e)); };
