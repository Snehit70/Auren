/**
 * The state gallery: `auren://demo/<scene>?look=simple&theme=light` draws one state with an engine that only pretends.
 * It is in preview builds, where CI opens every scene and keeps a picture of it. A release build doesn't have it.
 */
import { Keyboard, Linking } from 'react-native';
import { fair } from './Desk';
import { native, standIn } from './engine';
import type { Engine, Item, Line, Link, Pc, Question, Snapshot, Step } from './engine';
import { start, useApp } from './store';
import type { App } from './store';

type Scene = { on?: Partial<Snapshot>; lines?: Partial<Line>[]; app?: Partial<App>; level?: boolean };
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const t0 = Date.now();

const link = (o: Partial<Link> = {}): Link => ({ kind: 'connected', via: 'wifi', host: '192.168.1.20', trying: false, lostAt: null, cert: '', restarted: false, proto: 2, phones: 1, ...o });
const pc = (o: Partial<Pc> = {}) => ({ state: 'idle', idle: true, brain: 'claude', mode: 'auto', effort: 'medium', codexEffort: 'medium', codexModel: '', safety: 'ask', voice: true, voiceName: 'Juniper', mascot: 'neri', version: '0.2.0', proto: 2, ...o }) as Pc;
const FP = '9f2c4e81a07b5d3360cc12ef8a94b7d15e03f6a2c8b94d70e1257fa3bc60d892';
const paired = { name: 'Studio PC', device: 'a1b2c3', fp: FP, hosts: ['192.168.1.20'], port: 8735, last: t0 };
const step = (tool: string, doing: string, did: string, how: Step['how'], ago: number, s = 3): Step => ({ tool, doing, did, how, at: t0 - ago, s });

const items: Item[] = [
  { id: 1, kind: 'file', title: 'Invoice for October', at: t0 - 2 * DAY, file: { name: 'invoice-october.pdf', size: 248_000, mime: 'application/pdf' } },
  { id: 2, kind: 'link', title: 'Train times to Pune', at: t0 - DAY, url: 'https://www.example.com/trains/pune?day=friday' },
  { id: 3, kind: 'text', title: 'Wi-Fi password for guests', at: t0 - 5 * 60 * MIN, text: 'Network: Studio Guest\nPassword: mango-river-42' },
  { id: 4, kind: 'file', title: 'Notes from the call', at: t0 - 90 * MIN, request: 'm3', file: { name: 'call-notes.md', size: 9_400, mime: 'text/markdown' } },
  { id: 5, kind: 'link', title: 'The recipe you asked for', at: t0 - 8 * MIN, url: 'https://www.example.com/recipes/dal' },
];
const past: Partial<Line>[] = [
  { id: 'm1', at: t0 - 2 * DAY, text: 'Find the invoice from October and send it here', source: 'voice', how: 'replied', reply: "It's in your Inbox.", replyAt: t0 - 2 * DAY + 14_000, endAt: t0 - 2 * DAY + 14_000, files: [1], model: 'Claude',
    steps: [step('files', 'searching your files', 'searched your files', 'done', 2 * DAY - 2000), step('phone', 'sending it to your phone', 'sent it to your phone', 'done', 2 * DAY - 9000)] },
  { id: 'm2', at: t0 - DAY, text: 'What time is my first meeting tomorrow?', source: 'typed', how: 'replied', reply: 'Your first meeting is at **9:30**, the design review with Mira. It runs for 45 minutes.', replyAt: t0 - DAY + 6000, endAt: t0 - DAY + 6000, model: 'Claude' },
  { id: 'm3', at: t0 - 90 * MIN, text: 'Write up the call and send me the notes', source: 'handsfree', how: 'replied', replyAt: t0 - 89 * MIN, endAt: t0 - 89 * MIN, files: [4], model: 'Claude',
    reply: 'Here are the three things you agreed on:\n\n1. Ship the new pricing page on **Friday**\n2. Mira checks the copy by Wednesday\n3. Move the old page to `/pricing-2025`\n\nThe full notes are in your Inbox.',
    steps: [step('files', 'reading the transcript', 'read the transcript', 'done', 90 * MIN - 3000), step('files', 'writing call-notes.md', 'wrote call-notes.md', 'done', 90 * MIN - 21_000)] },
];
const run = (o: Partial<Line>): Partial<Line> => ({ id: 'run', at: t0 - 24_000, text: "Check tomorrow's calendar and move the design review to the afternoon", source: 'voice', how: 'sent', run: 'x', model: 'Claude', began: true, ...o });
const steps = [step('calendar', 'reading your calendar', 'read your calendar', 'done', 21_000), step('calendar', 'finding a free hour', 'found a free hour', 'done', 14_000), step('browser', 'moving the design review', 'moved the design review', 'running', 5000)];
const working = { own: 'run', pc: pc({ state: 'working', idle: false, mine: true, detail: 'moving the design review', tool: 'browser', since: t0 - 5000, origin: 'phone:a1b2c3', request: 'Check' }) };
const LONG = `Hi Mira,\n\nThanks for the quick turn on the pricing page. Three things before Friday:\n\n${Array.from({ length: 12 }, (_, i) => `${i + 1}. The ${['headline', 'table', 'footnote'][i % 3]} on section ${i + 1} should match what we agreed in the call, including the new yearly price and the note about taxes.`).join('\n')}\n\nCan you confirm by Wednesday?\n\nSnehit`.replace('Snehit', 'Sam');
/** Each scene's question is a new one, so an answer to the last isn't taken for this. */
let asks = 0;
const ask = (questions: Partial<Question>[], o: object = {}) => ({
  own: 'run', pc: pc({ state: 'working', idle: false, mine: true, detail: 'waiting for your answer', since: t0 }),
  ask: { ask: `q${asks}`, questions: questions.map(q => ({ question: '', text: '', to: '', app: '', ...q })), complete: true, until: Date.now() + 118_000, carries: 300, owner: 'run', aside: false, answering: null, ...o },
}) as Partial<Snapshot>;
const DEL: Partial<Question> = { question: 'Delete the 14 screenshots in Downloads?' };
const MSG: Partial<Question> = { question: 'Send this message?', to: 'Mira', app: 'WhatsApp', text: LONG };
const asked = () => [run({ steps: steps.slice(0, 2), how: 'asked', asks: [{ ask: `q${asks}`, question: '', how: '', at: t0 }] })];
const talk = (o: object) => ({ talk: { id: 't', mode: 'hold', state: 'listening', text: '', since: Date.now() - 4000, ...o } }) as Partial<Snapshot>;
const hands = (o: object) => ({ hands: { on: true, phase: 'listening', muted: false, mutedAt: 0, ended: '', sound: '', ...o } }) as Partial<Snapshot>;
const done = (o: Partial<Line>) => run({ how: 'replied', endAt: t0 - 9000, replyAt: t0 - 9000, steps: steps.map(s => ({ ...s, how: 'done' as const })), reply: "Moved. The design review is now at **3:00 pm**, and Mira has been told.", ...o });
const pairing = (o: object) => ({ paired: null, pairing: { step: 'looking', why: '', text: '', pc: 'Studio PC', cert: '', want: FP, until: 0, first: true, ...o } }) as Partial<Snapshot>;
const off = (kind: Link['kind'], o: Partial<Link> = {}) => ({ link: link({ kind, lostAt: Date.now() - 40_000, ...o }) });
const words = (o: object) => ({ share: { kind: 'text', text: 'The design review moved to 3:00 pm. Can you bring the pricing page?', image: '', step: 'ready', action: '', why: '', reason: '', percent: 0, request: '', ...o } }) as Partial<Snapshot>;

const SCENES: Record<string, () => Scene> = {
  idle: () => ({}),
  empty: () => ({ lines: [], on: { inbox: { items: [], seen: 0, resetAt: 0 } } }),
  'inbox-empty': () => ({ on: { inbox: { items: [], seen: 0, resetAt: 0 } }, app: { page: 'inbox', raised: true } }),
  now: () => ({ lines: [...past, done({})], app: { raised: true } }),
  conversation: () => ({ lines: [...past, done({})], app: { page: 'conversation', raised: true } }),
  inbox: () => ({ app: { page: 'inbox', raised: true } }),
  item: () => ({ app: { page: 'inbox', raised: true, viewer: [3] } }),
  file: () => ({ app: { page: 'inbox', raised: true, viewer: [1] } }),
  thinking: () => ({ lines: [...past, run({})], on: { own: 'run', pc: pc({ state: 'thinking', idle: false, mine: true, since: t0 - 4000 }) } }),
  working: () => ({ lines: [...past, run({ steps })], on: working }),
  'working-open': () => ({ lines: [...past, run({ steps })], on: working, app: { raised: true } }),
  reply: () => ({ lines: [...past, done({})] }),
  reading: () => ({ lines: [...past, done({})], on: { voice: { status: 'ready', silent: '', unplugged: false, reading: { id: 'run', from: 0, to: 6, paused: false } } }, app: { raised: true } }),
  failed: () => ({ lines: [...past, run({ steps, how: 'failed', why: 'the calendar page did not load', endAt: t0 })] }),
  stopped: () => ({ lines: [...past, run({ steps, how: 'stopped', endAt: t0 })], app: { raised: true } }),
  waiting: () => ({ lines: [...past, run({ how: 'waiting', began: false })], on: off('unreachable') }),
  unsure: () => ({ lines: [...past, run({ how: 'unsure' })], app: { raised: true } }),
  desk: () => ({ on: { pc: pc({ state: 'working', idle: false, origin: 'desk', request: 'Tidy the downloads folder', detail: 'moving files', since: t0 - 30_000 }) } }),
  draft: () => ({ app: { draft: 'Remind me to call the bank at four, and put the number in the note' } }),
  tall: () => ({ app: { draft: LONG, tall: true, raised: true } }),
  talk: () => ({ on: talk({ text: 'Find the photo from Friday and' }), level: true }),
  'talk-locked': () => ({ on: talk({ mode: 'locked', text: 'Find the photo from Friday and send it to my phone' }), level: true }),
  hands: () => ({ on: { ...hands({ sound: 'Pixel Buds' }), ...talk({ mode: 'locked', state: 'live' }) }, level: true }),
  'hands-reply': () => ({ lines: [...past, done({})], on: { ...hands({ phase: 'speaking' }), voice: { status: 'ready', silent: '', unplugged: false, reading: { id: 'run', from: 0, to: 6, paused: false } } } }),
  'hands-muted': () => ({ on: hands({ phase: 'muted', muted: true, mutedAt: Date.now() - 20_000 }) }),
  ask: () => ({ lines: asked(), on: ask([DEL]) }),
  'ask-message': () => ({ lines: asked(), on: ask([MSG], { carries: 0 }) }),
  'ask-several': () => ({ lines: asked(), on: ask([DEL, { question: 'Empty the trash after that?' }, { question: 'Restart the PC when it is done?' }]) }),
  'ask-low': () => ({ lines: asked(), on: ask([DEL], { until: Date.now() + 21_000 }) }),
  'ask-aside': () => ({ lines: asked(), on: ask([DEL], { aside: true }) }),
  offline: () => ({ on: off('unreachable') }),
  'offline-open': () => ({ on: off('unreachable'), app: { raised: true } }),
  link: () => ({ app: { sheet: { kind: 'link' } } }),
  'link-lost': () => ({ on: { ...off('refused'), system: { ...useApp.getState().system, tailscale: true } }, app: { sheet: { kind: 'link' } } }),
  identity: () => ({ on: off('identity', { cert: FP.split('').reverse().join('') }), app: { sheet: { kind: 'cert' } } }),
  removed: () => ({ on: off('revoked') }),
  connecting: () => ({ on: { link: link({ kind: 'connecting' }) } }),
  fresh: () => ({ app: { sheet: { kind: 'fresh' } } }),
  menu: () => ({ app: { page: 'conversation', raised: true, sheet: { kind: 'conversationMenu' } } }),
  mic: () => ({ app: { sheet: { kind: 'mic' } } }),
  unpair: () => ({ app: { sheet: { kind: 'unpair' }, route: ['settings'] } }),
  settings: () => ({ app: { route: ['settings'] } }),
  look: () => ({ app: { route: ['settings', 'look'] } }),
  voice: () => ({ app: { route: ['settings', 'voice'] }, on: { voice: { status: 'downloading', done: 21.4, total: 66, silent: '', unplugged: false } } }),
  brain: () => ({ app: { route: ['settings', 'brain'] } }),
  notifications: () => ({ app: { route: ['settings', 'notifications'] } }),
  safety: () => ({ app: { route: ['settings', 'safety'] } }),
  privacy: () => ({ app: { route: ['settings', 'privacy'] } }),
  about: () => ({ app: { route: ['settings', 'about'] } }),
  pc: () => ({ app: { route: ['settings', 'pc'] } }),
  welcome: () => ({ on: { paired: null, link: link({ kind: 'unpaired' }) }, lines: [] }),
  'pair-show': () => ({ on: { paired: null }, app: { route: ['pair:show'] } }),
  'pair-none': () => ({ on: { paired: null }, app: { route: ['pair:none'] } }),
  'pair-scan': () => ({ on: { paired: null }, app: { route: ['pair:show', 'pair:scan'] } }),
  'pair-paste': () => ({ on: { paired: null }, app: { route: ['pair:show', 'pair:paste'] } }),
  'pair-trying': () => ({ on: pairing({ step: 'checking' }), app: { route: ['pair:show', 'pair:trying'] } }),
  'pair-reach': () => ({ on: pairing({ step: 'failed', why: 'reach' }), app: { route: ['pair:show', 'pair:trying'] } }),
  'pair-used': () => ({ on: pairing({ step: 'failed', why: 'used' }), app: { route: ['pair:show', 'pair:trying'] } }),
  choose: () => ({ on: { ...pairing({ step: 'done' }), paired }, lines: [], app: { chosen: false } }),
  share: () => ({ on: words({}) }),
};

let beat: ReturnType<typeof setInterval> | undefined;
function pose(url: string) {
  const [, name, query = ''] = /^auren:\/\/demo\/([\w-]+)\??(.*)$/.exec(url) ?? [];
  const make = SCENES[name];
  if (!make) return;
  const q = Object.fromEntries(query.split('&').map(p => p.split('=')));
  asks += 1;
  const scene = make();
  const all: Partial<Snapshot> = {
    paired, link: link(), pc: pc(), inbox: { items, seen: 3, resetAt: 0 },
    system: { mic: true, camera: true, notify: true, asksNotify: true, battery: false, saver: false, install: false, tile: false, addsTile: true, cut: false, tailscale: false, netbird: false, id: 'app.auren.phone', model: 'Pixel 9', android: '16' },
    update: { status: 'current', release: null, done: 0, why: '', version: '0.2.0', here: false, page: '' }, voice: { status: 'ready', silent: '', unplugged: false }, ...scene.on,
  };
  const heard: Record<string, ((e: { json: string }) => void)[]> = {};
  const own: Record<string, unknown> = {
    snapshot: () => JSON.stringify(all),
    notes: () => JSON.stringify({ look: q.look, appearance: q.theme ?? 'dark', chosen: 'yes', still: '', told: 'yes' }),
    remember: () => undefined,
    lines: (before: string | null) => Promise.resolve(JSON.stringify(before ? [] : scene.lines ?? past)),
    ask: () => Promise.resolve('{"held":"empty"}'), act: () => Promise.resolve('{}'), readPairing: () => Promise.resolve('{"bad":"no"}'),
    addListener: (event: string, f: (e: { json: string }) => void) => {
      (heard[event] ??= []).push(f);
      return { remove: () => { heard[event] = heard[event].filter(g => g !== f); } };
    },
  };
  fair.watch = false;
  Keyboard.dismiss();
  standIn(new Proxy(own, { get: (o, k) => o[k as string] ?? (() => Promise.resolve('ok')) }) as unknown as Engine);
  start();
  useApp.setState({ viewer: null, route: [], tall: false, draft: '', page: 'now', raised: false, broken: false, voiceFolded: false, ...scene.app });
  clearInterval(beat);
  if (scene.level) beat = setInterval(() => heard.level?.forEach(f => f({ json: JSON.stringify({ level: 0.35 + 0.3 * Math.sin(Date.now() / 180) + 0.2 * Math.random() }) })), 100);
}
export function demos() {
  const id = (JSON.parse(native.snapshot()) as Partial<Snapshot>).system?.id;
  if (id === 'app.auren.phone') return;
  Linking.getInitialURL().then(url => { if (url) pose(url); }).catch(() => undefined);
  Linking.addEventListener('url', ({ url }) => pose(url));
}
