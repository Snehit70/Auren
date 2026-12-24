/** One store for both looks: what the engine sent, and where the person is in the app. */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, Linking, PermissionsAndroid } from 'react-native';
import { makeMutable, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { engine, tell } from './engine';
import type { Asked, Line, Note, Snapshot } from './engine';
import { doing, held, mood, note, noTalk } from './words';
import type { Act } from './words';

export type Page = 'now' | 'conversation' | 'inbox';
export type Look = 'companion' | 'simple';
export type Appearance = 'light' | 'dark' | 'system';
export type Sheet =
  | { kind: 'link' | 'fresh' | 'clearHistory' | 'clearInbox' | 'stopDesk' | 'mic' | 'unpair' | 'installs' | 'conversationMenu' | 'inboxMenu' | 'cert' }
  | { kind: 'effort'; value: string }
  | { kind: 'historyOff' }
  | { kind: 'open'; url: string }
  | { kind: 'unpaired'; pc: string; id: string }
  | { kind: 'instead'; text: string; pc: string; same: boolean };

type Mine = {
  lines: Record<string, Line>; ids: string[]; older: boolean;
  page: Page; raised: boolean; look: Look; appearance: Appearance; still: boolean; chosen: boolean; mascot: string;
  draft: string; aside: string; editing: boolean; typing: number; tall: boolean;
  sheet: Sheet | null; route: string[]; viewer: number[] | null; find: string | null; picked: number[] | null; hidden: number[];
  toast: { text: string; n: number; act?: { label: string; run: () => void } } | null;
  voiceFolded: boolean; mic: 'ask' | 'denied' | 'blocked'; told: boolean; broken: boolean;
};
export type App = Snapshot & Mine;

const blank: Snapshot = {
  paired: null,
  link: { kind: 'connecting', via: '', host: '', trying: false, lostAt: null, cert: '', restarted: false, proto: 0, phones: 0 },
  pc: { state: 'idle', detail: '', since: 0, origin: '', request: '', mine: false, transcript: '', reply: '', tool: '', silent: false,
    remind: false, steps: [], brain: '', mode: '', effort: '', codexEffort: '', codexModel: '', safety: '', voice: true, voiceName: '',
    mascot: '', version: '', proto: 0, idle: false },
  own: '', stopping: null, fresh: '', ask: null, talk: null,
  hands: { on: false, phase: 'link', muted: false, mutedAt: 0, ended: '', sound: '' },
  voice: { status: 'missing', silent: '', unplugged: false },
  pending: {}, refused: {},
  prefs: { vibration: true, sounds: false, notifyQuestions: true, notifyReplies: true, notifyInbox: true, lockText: false, stay: false,
    readAloud: false, history: 30 },
  system: { mic: false, camera: false, notify: false, asksNotify: true, battery: false, saver: false, install: false, tile: false, addsTile: false,
    cut: false, tailscale: false, netbird: false, id: '', model: '', android: '' },
  inbox: { items: [], seen: 0, resetAt: 0 }, files: {}, pairing: null,
  update: { status: 'unknown', release: null, done: 0, why: '', version: '', page: '' },
  share: null, go: null,
};
/** The engine leaves out what is empty, so every value is laid over its blank one. `files` and the like are whole. */
const WHOLE = new Set(['paired', 'ask', 'talk', 'files', 'pending', 'refused', 'pairing', 'share', 'go', 'stopping']);
function over(o: Partial<Snapshot>): Partial<Snapshot> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    const b = blank[k as keyof Snapshot];
    out[k] = v && b && typeof v === 'object' && !WHOLE.has(k) ? { ...(b as object), ...(v as object) } : v;
  }
  const link = out.link as Snapshot['link'] | undefined;
  if (link && !link.lostAt) out.link = { ...link, lostAt: null };
  return out as Partial<Snapshot>;
}
const full = (l: Partial<Line>): Line => ({
  id: '', at: 0, text: '', source: 'typed', how: 'sent', why: '', reply: '', replyAt: 0, endAt: 0, run: '', model: '', answers: '',
  fresh: false, ...l, steps: l.steps ?? [], asks: l.asks ?? [], files: l.files ?? [],
});

export const useApp = create<App>(() => ({
  ...blank, lines: {}, ids: [], older: true, page: 'now', raised: false, look: 'companion', appearance: 'system', still: false, chosen: false,
  mascot: 'neri', draft: '', aside: '', editing: false, typing: 0, tall: false, sheet: null, route: [], viewer: null, find: null, picked: null,
  hidden: [], toast: null, voiceFolded: false, mic: 'ask', told: false, broken: false,
}));
const get = useApp.getState;
const set = useApp.setState;
/** Several fields at once, drawn again only when one of them changes. */
export const usePick = <T extends object>(pick: (s: App) => T) => useApp(useShallow(pick));

/** The microphone's level, from 0 to 1, straight to the drawing thread. */
export const level = makeMutable(0);

// --- what the engine sends ---------------------------------------------------------------------------------------

function change(o: Partial<Snapshot>) {
  const was = get();
  const next = { ...over(o) } as Partial<App>;
  if ('ask' in o) {
    const old = was.ask?.ask;
    const now = o.ask?.ask;
    if (now && now !== old) {
      // What was being typed before a question can't be mistaken for its answer: it waits, and comes back after.
      Keyboard.dismiss();
      if (was.draft) {
        const aside = join(was.aside, was.draft);
        Object.assign(next, { aside, draft: '' });
        clearTimeout(saving);
        keep('aside', aside);
        keep('draft', '');
      }
      if (!o.ask?.aside) Object.assign(next, { sheet: null });
    }
    if (!now && old && was.aside && !was.draft) setTimeout(unpark, 0);
  }
  if (o.hands && o.hands.on && !was.hands.on) next.voiceFolded = false;
  if (o.go) setTimeout(() => go(o.go!), 0);
  set(next);
}
function put(rows: Partial<Line>[], gone: string[] = [], all = false) {
  const lines = all ? {} : { ...get().lines };
  for (const id of gone) delete lines[id];
  for (const r of rows) lines[r.id!] = full(r);
  set({ lines, ids: Object.values(lines).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).map(l => l.id) });
}
const PAGE = 60;
let loading = false;
export async function loadOlder() {
  const s = get();
  if (loading || !s.older) return;
  loading = true;
  try {
    const rows: Partial<Line>[] = JSON.parse(await engine().lines(s.ids[0] ?? null, PAGE));
    put(rows);
    set({ older: rows.length === PAGE });
  } finally {
    loading = false;
  }
}

let undo: (() => void) | null = null;
/** Listen first, then read the picture, so nothing falls between the two. */
export function start() {
  undo?.();
  const e = engine();
  const on = <T,>(name: string, f: (o: T) => void) => e.addListener(name, ev => f(JSON.parse(ev.json)));
  const subs = [
    on<Partial<Snapshot>>('change', change),
    on<{ put: Partial<Line>[]; gone: string[]; all?: boolean }>('lines', o => {
      if (o.all) {
        put([], [], true);
        set({ older: true });
        tell(loadOlder());
      } else put(o.put, o.gone);
    }),
    on<{ level: number }>('level', o => { level.value = withTiming(Math.min(1, Math.max(0, o.level)), { duration: 80 }); }),
    on<Note>('note', o => {
      const s = get();
      const text = note(o.kind, o.text ?? '', s.paired?.name ?? 'your PC');
      if (o.kind === 'talk' && o.text === 'permission') set({ sheet: { kind: 'mic' } });
      else if (text) say(text);
    }),
    on<{ key: 'enter' | 'esc' }>('key', o => { if (o.key === 'enter') tell(send()); else back(); }),
    on<{ text: string }>('draft', o => {
      const s = get();
      if (!s.ask) return write(join(s.draft, o.text));
      const aside = join(s.aside, o.text);
      set({ aside });
      keep('aside', aside);
    }),
  ];
  const kept = JSON.parse(e.notes()) as Record<string, string>;
  set({
    ...blank, ...over(JSON.parse(e.snapshot())), lines: {}, ids: [], older: true, sheet: null, toast: null,
    look: kept.look === 'simple' ? 'simple' : 'companion', appearance: (kept.appearance as Appearance) || 'system', still: kept.still === 'yes',
    chosen: kept.chosen === 'yes', mascot: kept.mascot || 'neri', draft: kept.draft ?? '', aside: kept.aside ?? '', told: kept.told === 'yes',
    page: (kept.page as Page) || 'now', raised: kept.raised === 'yes',
  });
  spared = kept.spared === 'yes';
  unpark();
  tell(loadOlder());
  const app = AppState.addEventListener('change', now => { if (now === 'active') tell(engine().look()); });
  const goal = get().go;
  if (goal) setTimeout(() => go(goal), 0);
  undo = () => { subs.forEach(s => s.remove()); app.remove(); };
  return undo;
}
const join = (a: string, b: string) => (a.trim() ? `${a.trimEnd()} ${b}` : b);

// --- small things -----------------------------------------------------------------------------------------------

let toasts = 0;
export function say(text: string, act?: { label: string; run: () => void }) {
  const n = ++toasts;
  set({ toast: { text, n, act } });
  AccessibilityInfo.announceForAccessibility(text);
  setTimeout(() => { if (get().toast?.n === n) set({ toast: null }); }, act ? 5000 : 3500);
}
function keep(key: string, value: string) { engine().remember(key, value); }

let saving: ReturnType<typeof setTimeout> | undefined;
export function write(draft: string) {
  set({ draft });
  clearTimeout(saving);
  saving = setTimeout(() => keep('draft', draft), 300);
}
/** Bring back what was being typed before a question, once the field is free. */
function unpark() {
  const s = get();
  if (s.ask || s.draft || !s.aside) return;
  write(s.aside);
  keep('draft', s.aside);
  keep('aside', '');
  set({ aside: '' });
}
export const setLook = (look: Look) => { set({ look }); keep('look', look); };
export const setAppearance = (appearance: Appearance) => { set({ appearance }); keep('appearance', appearance); };
let spared = false;
/** Battery Saver makes the desk a lighter one while it is on. Said once, ever. */
export function spare() {
  if (spared) return;
  spared = true;
  keep('spared', 'yes');
  say('Using a lighter desk to save power.');
}
export const setStill = (still: boolean) => { set({ still }); keep('still', still ? 'yes' : ''); };
export const setMascot = (mascot: string) => { set({ mascot }); keep('mascot', mascot); };
export const setTold = () => { set({ told: true }); keep('told', 'yes'); };
export const begin = () => { set({ chosen: true, route: [], page: 'now', raised: false }); keep('chosen', 'yes'); tell(engine().cancelPairing()); };

export function show(page: Page, raised = true) {
  set({ page, raised, find: null, picked: null });
  keep('page', page);
  keep('raised', raised ? 'yes' : '');
}
export const lower = () => { Keyboard.dismiss(); set({ raised: false, find: null, picked: null }); keep('raised', ''); };
export const focus = () => set(s => ({ typing: s.typing + 1 }));
export const openSheet = (sheet: Sheet | null) => { Keyboard.dismiss(); set({ sheet }); };
export const push = (page: string) => { Keyboard.dismiss(); set(s => ({ route: [...s.route, page], sheet: null })); };
export const pop = () => { Keyboard.dismiss(); set(s => ({ route: s.route.slice(0, -1) })); };

/** Whatever is on top closes first. False when there is nothing left, so Android leaves the app. */
export function back(): boolean {
  const s = get();
  if (s.talk && s.talk.mode && !s.hands.on) { tell(engine().dropTalk('')); return true; }
  if (s.ask && !s.ask.aside) { tell(engine().later(s.ask.ask, true)); return true; }
  if (s.sheet) { set({ sheet: null }); return true; }
  if (s.hands.on && !s.voiceFolded) { set({ voiceFolded: true }); return true; }
  if (s.viewer) { set({ viewer: null }); return true; }
  if (s.tall) { set({ tall: false }); return true; }
  if (s.route.length) {
    if (s.route.at(-1) === 'pair:trying') tell(engine().cancelPairing());
    pop();
    return true;
  }
  if (s.picked) { set({ picked: null }); return true; }
  if (s.find !== null) { set({ find: null }); return true; }
  if (s.look === 'companion' && s.raised) { lower(); return true; }
  if (s.look === 'simple' && s.page !== 'now') { show('now'); return true; }
  return false;
}

let opened = '';
/** Pairing links that opened the app. The one it started with is still there when Android draws the page again. */
export function links() {
  const open = (url: string) => { if (/^auren:\/\/pair/i.test(url)) tell(offer(url).then(bad => { if (bad) say(bad === 'new' ? 'This code needs a newer app.' : "That isn't an Auren code."); })); };
  tell(Linking.getInitialURL().then(url => { if (url && url !== opened) open(opened = url); }));
  const sub = Linking.addEventListener('url', ({ url }) => open(url));
  return () => sub.remove();
}
/** Pair with what a code or a link says. With a PC already paired it asks first. */
export async function offer(text: string): Promise<string> {
  const r = JSON.parse(await engine().readPairing(text)) as { pc?: string; same?: boolean; bad?: string };
  if (r.bad) return r.bad;
  if (get().paired) set({ sheet: { kind: 'instead', text, pc: r.pc ?? 'this PC', same: !!r.same } });
  else await pairWith(text);
  return '';
}
export async function pairWith(text: string) {
  set(s => ({ sheet: null, route: [...s.route.filter(r => !/^pair:(scan|paste|trying)/.test(r)), 'pair:trying'] }));
  await engine().pair(text);
}

function go(g: NonNullable<Snapshot['go']>) {
  tell(engine().went(g.n));
  set({ sheet: null, viewer: null, route: [] });
  if (g.to === 'pair') return push('pair:show');
  if (g.to === 'inbox') {
    show('inbox');
    if (g.id) set({ viewer: [Number(g.id)] });
  } else if (g.to === 'type') { show('now'); focus(); }
  else if (g.to === 'ask') {
    const ask = get().ask;
    if (!ask || (g.id && g.id !== ask.ask)) { show('now'); say(note('closed', '', '')); }
    else tell(engine().later(ask.ask, false));
  } else {
    show('now');
    if (g.to === 'talk' && !get().system.mic) set({ sheet: { kind: 'mic' } });
  }
}

// --- requests ---------------------------------------------------------------------------------------------------

export const LIMIT = 4000;
export async function send() {
  const s = get();
  const text = s.draft.trim();
  if (!text) return;
  const r = JSON.parse(await engine().ask(text)) as Asked;
  if (r.id) {
    write('');
    unpark();
    set({ editing: false, tall: false });
    Keyboard.dismiss();
    if (s.page !== 'conversation' || !s.raised) show('now');
    return;
  }
  if ((r.held === 'bare' || r.held === 'question') && s.ask) {
    Keyboard.dismiss();
    tell(engine().later(s.ask.ask, false));
  }
  const why = held(r.held ?? '', text.length);
  if (why) say(why);
}
/** Put words in the field to look over, never to send by themselves. What was there comes back after. */
export function fill(text: string, editing = false) {
  const s = get();
  if (s.draft.trim() && s.draft !== text) {
    const was = s.draft;
    say('Your draft was replaced.', { label: 'Put it back', run: () => write(was) });
  }
  write(text);
  set({ editing });
  if (s.look === 'companion' && !s.raised) show('now');
  focus();
}
export function act(line: Line, what: Act) {
  if (what === 'edit' || what === 'reask') return fill(line.text, what === 'edit');
  if (what === 'again' || what === 'anyway') {
    tell(engine().act(line.id, 'now').then(j => {
      const why = held((JSON.parse(j) as Asked).held ?? '', line.text.length);
      if (why) say(why);
      else show('now');
    }));
    return;
  }
  tell(engine().act(line.id, what));
}
/** What Now shows: this phone's own request while it runs, else the last one. Nothing right after a fresh start. */
export function current(s: App): Line | undefined {
  const l = s.lines[s.own] ?? s.lines[s.ids[s.ids.length - 1]];
  return l?.fresh ? undefined : l;
}
/** Everything this phone kept, for a search. */
export async function loadAll() { while (get().older) await loadOlder(); }

// --- voice ------------------------------------------------------------------------------------------------------

/** Ask for the microphone, and remember when Android stopped asking. */
export async function askMic(): Promise<boolean> {
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  await engine().look();
  set({ mic: r === 'granted' ? 'ask' : r === 'never_ask_again' ? 'blocked' : 'denied' });
  return r === 'granted';
}
async function begun(said: Promise<string>): Promise<boolean> {
  const r = await said;
  if (r === 'ok') return true;
  if (r === 'permission') set({ sheet: { kind: 'mic' } });
  else say(noTalk(r, get().paired?.name ?? 'your PC') || "Couldn't start listening.");
  return false;
}
export const talk = (mode: 'hold' | 'locked') => begun(engine().talk(mode));
export const talkNow = () => begun(engine().talkNow());
export async function handsFree() {
  Keyboard.dismiss();
  set({ voiceFolded: false });
  return begun(engine().hands(true));
}

// --- what is worked out -----------------------------------------------------------------------------------------

export function useNow(every: number, on = true): number {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    tick(Date.now());
    const t = setInterval(() => tick(Date.now()), every);
    return () => clearInterval(t);
  }, [every, on]);
  return now;
}
export function useMood() {
  const s = usePick(a => ({ link: a.link, pc: a.pc, own: a.own, ask: a.ask, talk: a.talk, hands: a.hands,
    reading: !!a.voice.reading && !a.voice.reading.paused, line: current(a) }));
  const at = useNow(1000);
  const all = { ...s, now: at };
  return { mood: mood(all), words: doing(all), now: at };
}
export const useName = () => useApp(s => s.paired?.name || 'your PC');
/** Talk and headphones work when the PC is there and free. While this phone's own request runs, Talk is Stop. */
export const free = (s: App) => s.link.kind === 'connected' && s.pc.idle && !s.own;
export const busyElsewhere = (s: App) => s.link.kind === 'connected' && !s.pc.idle && !s.own && !s.talk && !s.hands.on && !!s.pc.origin;
export const unseen = (s: App) => s.inbox.items.filter(i => i.id > s.inbox.seen && !s.hidden.includes(i.id)).length;
