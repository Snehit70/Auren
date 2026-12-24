/** Settings: one plain layout for both looks, one page at a time. */
import { memo, useState } from 'react';
import type { ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine, tell } from './engine';
import type { Prefs } from './engine';
import { Mascot, mascotName, MASCOTS, useMascot } from './Mascot';
import { askNotify } from './Now';
import { openSheet, pop, push, say, setAppearance, setLook, setMascot, setStill, useApp, useMood, useName, useNow, usePick } from './store';
import type { Appearance, Look } from './store';
import { Mini } from './Mini';
import { Plain, T, useColors, useRoom } from './theme';
import { Button, Do, IconButton, Press, Progress, Radio, Row, s as ui, Segments, Spin, Toggle } from './ui';
import { Appear } from './fade';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Wire } from './Wire';
import { clock, day, mascotLine, older, SAFETY, sentence, via, wire } from './words';

export function PageView({ title, children, onBack = pop, foot }: { title: string; children: ReactNode; onBack?: () => void; foot?: ReactNode }) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { margin, width } = useRoom();
  return (
    <View style={[at.page, { backgroundColor: c.bg, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]} accessibilityViewIsModal>
      <View style={[at.top, { paddingHorizontal: margin - 12 }]}>
        <IconButton name="arrow-left" label="Back" onPress={onBack} />
        <T size="title" weight="bold" accessibilityRole="header" style={at.fill}>{title}</T>
      </View>
      <ScrollView contentContainerStyle={[at.body, { paddingHorizontal: margin, paddingBottom: inset.bottom + 32, width: Math.min(width - inset.left - inset.right, 640) }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {foot && <View style={{ paddingHorizontal: margin, paddingBottom: inset.bottom + 12, paddingTop: 8 }}>{foot}</View>}
    </View>
  );
}
const Say = ({ children, bad }: { children: string; bad?: boolean }) => <T size="second" color={bad ? 'bad' : 'second'} style={at.say}>{children}</T>;
/** What a group of rows is about. */
const Group = ({ children }: { children: string }) => <T size="second" weight="semi" color="second" accessibilityRole="header" style={at.group}>{children}</T>;
const Head = ({ children, first }: { children: string; first?: boolean }) => <T size="question" weight="bold" accessibilityRole="header" style={first ? at.first : at.head}>{children}</T>;

export const LOOKS: Record<Look, string> = { companion: 'Companion', simple: 'Simple' };
const MODES: [Appearance, string, IconName][] = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System', 'circle-half']];
const MODE: Record<Appearance, string> = { light: 'light', dark: 'dark', system: 'follows system' };
const KEEP: [number, string][] = [[0, 'Off'], [7, '7 days'], [30, '30 days'], [-1, 'Keep everything']];
const keepName = (n: number) => KEEP.find(([k]) => k === n)?.[1] ?? `${n} days`;
const BRAINS: [string, string, string][] = [
  ['auto', 'Automatic', 'Claude answers. Codex steps in when Claude is unavailable.'], ['claude', 'Claude', 'Always Claude.'], ['codex', 'Codex', 'Always Codex.'],
];
const EFFORT: Record<string, string> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Maximum' };

export const Settings = memo(function Settings({ page }: { page: string }) {
  return <Plain>{page === 'pc' ? <PcPage /> : page === 'look' ? <LookPage /> : page === 'voice' ? <VoiceSettings />
    : page === 'brain' ? <BrainPage /> : page === 'notifications' ? <NotifyPage /> : page === 'safety' ? <SafetyPage /> : page === 'privacy' ? <PrivacyPage />
      : page === 'about' ? <AboutPage /> : page === 'licences' ? <Licences /> : <Home />}</Plain>;
});

export const Dot = ({ kind, size: d = 11 }: { kind: 'full' | 'half' | 'hollow'; size?: number }) => {
  const c = useColors();
  return <View style={{ width: d, height: d, borderRadius: d, borderWidth: 2, borderColor: kind === 'hollow' ? c.second : c.good, backgroundColor: kind === 'full' ? c.good : 'transparent', overflow: 'hidden' }}>
    {kind === 'half' && <View style={{ width: '50%', height: '100%', backgroundColor: c.good }} />}
  </View>;
};

/** Every row says how things stand: its icon changes with it, and the words under the title are its value. */
function Home() {
  const c = useColors();
  const name = useName();
  const { mood, now } = useMood();
  const s = usePick(a => ({ link: a.link, look: a.look, appearance: a.appearance, aloud: a.prefs.readAloud, brain: a.pc.mode, history: a.prefs.history, safety: a.pc.safety, update: a.update.status === 'available', version: a.update.version, notify: a.system.notify }));
  const w = wire(s.link, name, now);
  const on = s.link.kind === 'connected';
  const row = (page: string, icon: IconName, title: string, value: string, tint = c.accent) => <Row icon={icon} tint={tint} title={title} more={value} onPress={() => push(page)} />;
  return (
    <PageView title="Settings">
      <Press wash onPress={() => push('pc')} label={`${w.long}, connection details`} style={[at.pc, ui.wash]}>
        <Mascot mood={mood} height={92} />
        <View style={at.fill}>
          <T size="title" weight="bold">{name}</T>
          <View style={[ui.line, ui.gap4]}>
            <Icon name={on ? 'wifi-high' : 'wifi-slash'} size={18} weight={1} color={on ? c.good : c.warn} />
            <T size="second" color="second" style={ui.shrink}>{on ? (via(s.link) ? `Connected by ${via(s.link)}` : 'Connected') : w.long}</T>
          </View>
        </View>
      </Press>
      <Group>This phone</Group>
      {row('look', 'palette', 'Look', `${LOOKS[s.look]}, ${MODE[s.appearance]}`)}
      {row('voice', s.aloud ? 'speaker-high' : 'speaker-slash', 'Voice', s.aloud ? 'Reads replies aloud' : "Doesn't read replies aloud")}
      {row('notifications', s.notify ? 'bell' : 'bell-slash', 'Notifications', s.notify ? 'On' : "Off, so you won't know when Auren asks something", s.notify ? c.accent : c.warn)}
      {row('privacy', 'clock-counter-clockwise', 'Privacy and history', s.history === 0 ? 'History is off' : s.history < 0 ? 'Keeps everything' : `Keeps ${keepName(s.history)}`)}
      <Group>{name}</Group>
      {row('brain', 'brain', 'Brain', BRAINS.find(b => b[0] === s.brain)?.[1] ?? 'Who answers, and how hard it thinks')}
      {row('safety', 'shield-check', 'Safety', SAFETY[s.safety]?.name ?? 'When Auren asks first')}
      <Group>Auren</Group>
      {row('about', s.update ? 'download-simple' : 'info', 'About', s.update ? 'An update is ready' : `Version ${s.version}`)}
      <Row icon="link-break" title={`Unpair ${name}`} color="bad" onPress={() => openSheet({ kind: 'unpair' })} />
    </PageView>
  );
}

function PcPage() {
  const c = useColors();
  const name = useName();
  const now = useNow(1000);
  const s = usePick(a => ({ link: a.link, pc: a.pc, paired: a.paired, sys: a.system }));
  const w = wire(s.link, name, now);
  const on = s.link.kind === 'connected';
  const details = [name, `Address: ${s.link.host || s.paired?.hosts.join(', ')}:${s.paired?.port}`, `Auren ${s.pc.version || 'version unknown'}`, `Phone ID: ${s.paired?.device}`, `Android ${s.sys.android}, ${s.sys.model}`].join('\n');
  return (
    <PageView title={name}>
      <Wire part={on ? 1 : 0.5} broken={!on && !s.link.trying} moving={!on && s.link.trying} />
      <T size="title" weight="bold" center>{on ? (via(s.link) ? `Connected by ${via(s.link)}` : 'Connected') : w.long}</T>
      {!!w.more && <T color="second" center style={ui.gap4}>{w.more}</T>}
      <View style={ui.gap24} />
      {!on && <Button icon="arrows-clockwise" onPress={() => tell(engine().retry())} busy={s.link.trying} style={at.gap}>Try now</Button>}
      {!on && s.sys.tailscale && <Do icon="arrow-square-out" onPress={() => tell(engine().openApp('com.tailscale.ipn'))}>Open Tailscale</Do>}
      {!on && s.sys.netbird && <Do icon="arrow-square-out" onPress={() => tell(engine().openApp('io.netbird.client'))}>Open NetBird</Do>}
      <Row icon="asterisk" title="Auren on the PC" value={s.pc.version || (on ? 'Before 0.2' : '')} />
      <Row icon="globe" title="Address" value={s.link.host || s.paired?.hosts[0] || ''} />
      <Row icon="clock-counter-clockwise" title="Last connected" value={on ? 'Now' : s.paired?.last ? `${day(s.paired.last, now)}, ${clock(s.paired.last)}` : ''} />
      {older(s.link) && <Row icon="warning" tint={c.warn} title="Some features need a newer Auren on the PC." more="Reading a whole question before you answer, how each request ended, talking during a question, and changing the brain or voice from here." />}
      <Row icon="fingerprint" title="See details" more="The certificate codes this phone checks" onPress={() => openSheet({ kind: 'cert' })} />
      <Row icon="copy" title="Copy details" onPress={() => { tell(engine().copy(details, false)); say('Copied'); }} />
      <Row icon="qr-code" title="Pair another PC" more={`This phone keeps ${name} until the new one works.`} onPress={() => push('pair:show')} />
    </PageView>
  );
}

/** Two small pictures of the app as it is now, one per look. */
export function Looks({ on, pick }: { on: Look; pick: (l: Look) => void }) {
  const c = useColors();
  const { width, margin } = useRoom();
  const w = (Math.min(width, 640) - margin * 2 - 16) / 2;
  return (
    <View style={at.looks} accessibilityRole="radiogroup">
      {(['companion', 'simple'] as const).map(l => (
        <Press key={l} role="radio" on={on === l} label={LOOKS[l]} onPress={() => pick(l)} style={{ width: w }}>
          <View style={[at.mini, { borderColor: on === l ? c.accent : c.hair }]}><Mini look={l} width={w - 6} /></View>
          <View style={at.pick}><Radio on={on === l} /><T size="row" weight="semi" style={ui.shrink}>{LOOKS[l]}</T></View>
        </Press>
      ))}
    </View>
  );
}
function LookPage() {
  const name = useName();
  const who = useMascot();
  const s = usePick(a => ({ look: a.look, mode: a.appearance, still: a.still, saver: a.system.saver, theirs: a.pc.mascot }));
  return (
    <PageView title="Look">
      <Looks on={s.look} pick={setLook} />
      <Head>Light or dark</Head>
      <View style={ui.gap12}><Segments label="Light or dark" all={MODES} on={s.mode} pick={setAppearance} /></View>
      <Head>Mascot</Head>
      <Say>{mascotLine(mascotName(who), name, !!s.theirs)}</Say>
      <View style={at.cast}>
        {s.theirs ? (['idle', 'listening', 'thinking', 'asking'] as const).map(m => <Mascot key={m} mood={m} height={76} who={who} />)
          : MASCOTS.map(m => (
            <Press key={m} role="radio" on={m === who} label={mascotName(m)} onPress={() => setMascot(m)} style={at.one}>
              <Mascot mood="idle" height={76} who={m} /><View style={ui.line}><Radio on={m === who} /><T weight="semi">{mascotName(m)}</T></View>
            </Press>
          ))}
      </View>
      <Row icon="battery-high" title="Lighter desk" more={s.saver ? 'On for now, because Battery Saver is on.' : 'Still pictures, no motion. Uses less power.'} right={<Toggle label="Lighter desk" on={s.still} onChange={setStill} />} />
    </PageView>
  );
}

const VOICES: [string, string][] = [
  ['Everly', 'US, rounded, soft, relaxed'], ['Juniper', 'US, cheerful, resonant'], ['Hugh', 'UK, soft, close, lively'], ['Trevor', 'US, buoyant, warm low core'],
];
const pref = (name: keyof Prefs) => (on: boolean) => tell(engine().prefer(name, on));
/** The voice model on this phone: getting it, and what went wrong. */
export function VoiceModel() {
  const s = useApp(a => a.voice);
  switch (s.status) {
    case 'unsupported': return <Say>This phone can't run Auren's voices. It uses Android's voice.</Say>;
    case 'missing': return <Row icon="user-sound" title="Auren's voice" more="A 66 MB download. Until then Android's voice reads." right={<Do onPress={() => tell(engine().voices('get'))}>Download</Do>} />;
    case 'downloading': return (
      <View style={at.model}>
        <Row icon="user-sound" title="Auren's voice" more={`${Math.round(s.done ?? 0)} of ${Math.round(s.total ?? 66)} MB`} right={<Do color="text" onPress={() => tell(engine().voices('cancel'))}>Cancel</Do>} />
        <Progress done={s.done ?? 0} total={s.total ?? 66} label="Downloading the voice" />
      </View>
    );
    case 'loading': return <Row icon="user-sound" title="Auren's voice" more="Loading" busy />;
    case 'failed': return <Row icon="user-sound" title="Auren's voice" note={s.why === 'space' ? 'Not enough space on this phone.' : s.why === 'offline' ? 'Download stopped. No internet.' : 'Download stopped.'} right={<Do onPress={() => tell(engine().voices('get'))}>Try again</Do>} />;
    default: return <Row icon="user-sound" title="Auren's voice" more="On this phone, 66 MB" right={<IconButton name="trash" size={22} label="Delete the voice from this phone" onPress={() => tell(engine().voices('remove'))} />} />;
  }
}
function refusal(why: string | undefined, pc: string) {
  return !why ? undefined : why === 'offline' ? `Connect to ${pc} to change this.` : `Couldn't change this. ${sentence(why)}.`;
}
function VoiceSettings() {
  const name = useName();
  const s = usePick(a => ({ prefs: a.prefs, on: a.pc.voiceName, status: a.voice.status, reading: a.voice.reading, pending: a.pending.voice, refused: a.refused.voice, old: older(a.link), mic: a.system.mic, linked: a.link.kind === 'connected' }));
  return (
    <PageView title="Voice">
      <Row icon="speaker-high" title="Read replies aloud" more="In hands-free, replies are always read." right={<Toggle label="Read replies aloud" on={s.prefs.readAloud} onChange={pref('readAloud')} />} />
      <VoiceModel />
      {!s.mic && <Row icon="microphone-slash" title="Microphone" note="No microphone access. Typing still works." onPress={() => openSheet({ kind: 'mic' })} />}
      <Head>Who speaks</Head>
      <Say>{s.old ? 'Update Auren on the PC to choose this here.' : `The same voice as on ${name}.`}</Say>
      {VOICES.map(([v, more]) => {
        const on = s.on === v;
        const playing = s.reading?.id === `sample:${v}`;
        return (
          <View key={v} style={ui.line}>
            <View style={at.fill}>
              <Row title={v} more={more} role="radio" on={on} busy={s.pending === v} onPress={s.old ? undefined : () => tell(engine().set('voice', v))} right={<Radio on={on} />} />
            </View>
            {s.status === 'ready' && <IconButton name={playing ? 'stop' : 'play'} weight={playing ? 2 : 0} label={playing ? 'Stop' : `Play ${v}`}
              onPress={() => tell(playing ? engine().reading('stop') : engine().sample(v, `Hi, I'm ${v}. I'll read your replies.`))} />}
          </View>
        );
      })}
      {!!s.refused && <Say bad>{refusal(s.refused, name)!}</Say>}
      <Head>Touch and sound</Head>
      <Row icon="vibrate" title="Vibration" more="A tick when listening starts, two pulses for a question." right={<Toggle label="Vibration" on={s.prefs.vibration} onChange={on => { tell(engine().prefer('vibration', on)); if (on) tell(engine().buzz('LISTENING')); }} />} />
      <Row icon="music-note" title="Sounds" more="Small taps, also outside hands-free." right={<Toggle label="Sounds" on={s.prefs.sounds} onChange={on => { tell(engine().prefer('sounds', on)); if (on) tell(engine().buzz('SENT')); }} />} />
    </PageView>
  );
}

function BrainPage() {
  const name = useName();
  const s = usePick(a => ({ mode: a.pc.mode, effort: a.pc.effort, codex: a.pc.codexEffort, model: a.pc.codexModel, brain: a.pc.brain, pending: a.pending, refused: a.refused, old: older(a.link), on: a.link.kind === 'connected' }));
  const [open, setOpen] = useState('');
  if (s.old || (!s.on && !s.mode)) return <PageView title="Brain"><T>{s.old ? 'Update Auren on the PC to choose this here.' : `Connect to ${name} to change this.`}</T></PageView>;
  const levels = (key: 'effort' | 'codex-effort', on: string, all: string[], more: string, title: string) => {
    const wait = s.pending[key];
    return (
      <View>
        <Row icon="gauge" title={title} more={wait ? 'Switching' : more} value={EFFORT[on] ?? sentence(on)} note={refusal(s.refused[key], name)} busy={!!wait} onPress={() => setOpen(open === key ? '' : key)} right={<Icon name={open === key ? 'caret-up' : 'caret-down'} size={18} />} />
        {open === key && <Appear ms={180} from={-8} style={at.inset}>{all.map(e => (
          <Row key={e} title={EFFORT[e]} role="radio" on={e === on} right={<Radio on={e === on} />}
            onPress={() => { setOpen(''); if (e === on) return; if (key === 'effort') openSheet({ kind: 'effort', value: e }); else tell(engine().set(key, e)); }} />
        ))}</Appear>}
      </View>
    );
  };
  return (
    <PageView title="Brain">
      <Head first>Who answers</Head>
      {BRAINS.map(([id, title, more]) => <Row key={id} title={title} more={more} role="radio" on={s.mode === id} busy={s.pending.brain === id} onPress={() => { if (s.mode !== id) tell(engine().set('brain', id)); }} right={<Radio on={s.mode === id} />} />)}
      {!!s.refused.brain && <Say bad>{refusal(s.refused.brain, name)!}</Say>}
      <Head>Effort</Head>
      <Say>More effort thinks longer and answers more carefully.</Say>
      {s.mode !== 'codex' && levels('effort', s.effort, ['low', 'medium', 'high', 'xhigh', 'max'], "Changing Claude's effort starts a fresh conversation.", 'Claude')}
      {s.mode !== 'claude' && levels('codex-effort', s.codex, ['minimal', 'low', 'medium', 'high', 'xhigh'], 'Used from your next request.', 'Codex')}
    </PageView>
  );
}

function NotifyPage() {
  const s = usePick(a => ({ p: a.prefs, sys: a.system }));
  const row = (key: keyof Prefs, icon: IconName, title: string, more?: string) => <Row icon={icon} title={title} more={more} right={<Toggle label={title} on={!!s.p[key]} onChange={pref(key)} />} />;
  return (
    <PageView title="Notifications">
      {!s.sys.notify && (
        <View style={at.gap}>
          <T weight="semi" color="warn">Notifications are off. You won't know if Auren asks something.</T>
          <Do icon="bell" onPress={() => tell(askNotify())}>{s.sys.asksNotify ? 'Turn on' : 'Open Android settings'}</Do>
        </View>
      )}
      {row('notifyQuestions', 'question', 'Questions', 'When Auren needs your answer')}
      {row('notifyReplies', 'chats-circle', 'Replies', "When a request finishes and you're not in the app")}
      {row('notifyInbox', 'tray', 'Inbox', 'When your PC sends something')}
      {row('lockText', 'lock-simple', 'Show text on lock screen', 'Off, it only says there is a reply or a question.')}
      {row('stay', 'wifi-high', 'Stay connected', 'For questions from the desk and inbox items while the app is closed. Uses more battery.')}
      {!s.sys.battery && s.p.stay && <Row icon="battery-high" title="Battery settings" more="Android may close the connection to save power." onPress={() => tell(engine().settings('battery'))} />}
      {s.sys.tile ? <Row icon="squares-four" title="Quick Settings tile" value="Added" /> : s.sys.addsTile
        ? <Row icon="squares-four" title="Add Auren to Quick Settings" more="One tap to talk, from any screen" onPress={() => tell(engine().addTile())} />
        : <Row icon="squares-four" title="Quick Settings tile" more="Swipe down twice, tap the pencil, then drag Auren into the panel." />}
      <Row icon="gear-six" title="Android's settings for Auren" onPress={() => tell(engine().settings('notifications'))} right={<Icon name="arrow-square-out" size={20} />} />
    </PageView>
  );
}

/** The four levels from the most careful down, on one line, with the PC's own marked. It is only changed there. */
function SafetyPage() {
  const c = useColors();
  const name = useName();
  const level = useApp(s => s.pc.safety);
  const all = Object.entries(SAFETY);
  return (
    <PageView title="Safety">
      <Say>{SAFETY[level] ? `How much Auren asks before it acts. Change it on ${name}.` : `${name} hasn't said which level it uses.`}</Say>
      <View style={ui.gap12}>
        {all.map(([id, it], i) => {
          const on = id === level;
          return (
            <View key={id} style={at.level} accessible accessibilityState={{ selected: on }} accessibilityLabel={`${it.name}${on ? ', in use' : ''}. ${it.more}`}>
              <View style={at.rail}>
                <View style={[at.rung, { backgroundColor: i ? c.hair : 'transparent' }]} />
                <View style={[at.stop, on ? { backgroundColor: c.accent, borderColor: c.accent, transform: [{ scale: 1.35 }] } : { borderColor: c.second }]} />
                <View style={[at.rung, at.fill, { backgroundColor: i < all.length - 1 ? c.hair : 'transparent' }]} />
              </View>
              <View style={[at.fill, at.words]}>
                <T size={on ? 'question' : 'row'} weight={on ? 'bold' : 'semi'} color={on ? 'text' : 'second'}>{it.name}</T>
                <T size={on ? 'reply' : 'second'} color={on ? 'text' : 'second'} style={ui.gap2}>{it.more}</T>
              </View>
            </View>
          );
        })}
      </View>
    </PageView>
  );
}
function PrivacyPage() {
  const c = useColors();
  const name = useName();
  const s = usePick(a => ({ keep: a.prefs.history, any: a.ids.length > 0, files: Object.values(a.files).some(f => f.path) }));
  return (
    <PageView title="Privacy and history">
      <Row icon="microphone" tint={c.accent} title="Your voice" more="Goes to your PC, then to AssemblyAI." />
      <Row icon="sparkle" tint={c.accent} title="Your requests" more="Go to the AI your PC uses." />
      <Row icon="device-mobile" tint={c.accent} title="On this phone" more="The pairing key, inbox, history and downloads." />
      <Row icon="lock-simple" tint={c.accent} title="Nothing else" more="No account, no analytics." />
      <Head>Keep history</Head>
      {KEEP.map(([n, t]) => <Row key={n} title={t} role="radio" on={s.keep === n} right={<Radio on={s.keep === n} />}
        onPress={() => { if (n === s.keep) return; if (n === 0 && s.any) openSheet({ kind: 'historyOff' }); else tell(engine().history(n)); }} />)}
      <Head>Clear</Head>
      <Row icon="trash" title="Clear history" more={`${name} keeps its own.`} color="bad" onPress={() => openSheet({ kind: 'clearHistory' })} />
      {s.files && <Row icon="trash" title="Clear downloads" more="They can be downloaded again while the PC has them." color="bad" onPress={() => { tell(engine().clearDownloads()); say('Downloads cleared'); }} />}
    </PageView>
  );
}

const REPO = 'https://github.com/kvm404/Auren';
function AboutPage() {
  const s = usePick(a => ({ u: a.update, sys: a.system }));
  const version = `Auren for Android ${s.u.version}`;
  return (
    <PageView title="About">
      <View style={at.pc}>
        <Mascot mood="idle" height={92} />
        <View style={at.fill}>
          <T size="title" weight="bold">Auren for Android</T>
          <T size="second" color="second" style={ui.gap4}>{`Version ${s.u.version}, on Android ${s.sys.android}, ${s.sys.model}`}</T>
        </View>
        <IconButton name="copy" size={22} label="Copy version" onPress={() => { tell(engine().copy(`${version}, Android ${s.sys.android}, ${s.sys.model}`, false)); say('Copied'); }} />
      </View>
      <View style={ui.gap12} />
      <UpdateRow />
      <Row icon="scroll" title="Licences" onPress={() => push('licences')} />
      <Row icon="bug" title="Report a problem" more="Opens GitHub in your browser. Nothing is sent by itself." onPress={() => tell(Linking.openURL(`${REPO}/issues/new`))} right={<Icon name="arrow-square-out" size={20} />} />
    </PageView>
  );
}
/** Older versions of the update's reasons are whole sentences and are shown as they are. */
const UPDATE: Record<string, string> = { offline: 'No internet.', limit: 'GitHub is limiting update checks. Try again in an hour.', space: 'Not enough space.', key: "This update isn't signed by the same key, so it wasn't installed." };
export function UpdateRow() {
  const { u, id } = usePick(a => ({ u: a.update, id: a.system.id }));
  if (id && id !== 'app.auren.phone') return <Row icon="arrows-clockwise" title="Updates" more="This is a preview build. It doesn't update itself." />;
  const check = () => tell(engine().checkUpdate());
  const get = () => tell(engine().update().then(ok => { if (!ok) openSheet({ kind: 'installs' }); }));
  switch (u.status) {
    case 'checking': return <Row icon="arrows-clockwise" title="Updates" more="Checking" busy />;
    case 'available': return (
      <View>
        <Row icon="arrows-clockwise" title={`${u.release?.version} is ready to download${u.release ? `, ${Math.round(u.release.size)} MB` : ''}`} right={<Do onPress={get}>Download</Do>} />
        <Do size="second" color="text" icon="arrow-square-out" onPress={() => tell(Linking.openURL(u.release?.page || `${REPO}/releases`))}>What's new</Do>
      </View>
    );
    case 'downloading': return (
      <View style={at.model}>
        <Row icon="arrows-clockwise" title="Downloading the update" more={`${Math.round(u.done)} of ${Math.round(u.release?.size ?? 0)} MB`} right={<Do color="text" onPress={() => tell(engine().cancelUpdate())}>Cancel</Do>} />
        <Progress done={u.done} total={u.release?.size ?? 1} label="Downloading the update" />
      </View>
    );
    case 'installing': return <Row icon="arrows-clockwise" title="Installing" more="Android will ask you to confirm." right={<Spin />} />;
    case 'failed': return (
      <Row icon="arrows-clockwise" title="Updates" note={UPDATE[u.why] ?? u.why} right={u.why === 'key' ? <Do onPress={() => tell(Linking.openURL(u.page || `${REPO}/releases`))}>Open the releases page</Do> : <Do onPress={u.release ? get : check}>Try again</Do>} />
    );
    default: return <Row icon="arrows-clockwise" title={u.status === 'current' ? `Up to date, ${u.version}` : 'Updates'} right={<Do onPress={check}>Check now</Do>} />;
  }
}
const LICENCES: [string, string, string][] = [
  ['Figtree', 'SIL Open Font License 1.1. Copyright the Figtree Project Authors.', 'https://github.com/erikdkennedy/figtree'],
  ['Phosphor Icons', 'MIT. Copyright Phosphor Icons.', 'https://github.com/phosphor-icons/core'],
  ['Auren\'s voices', 'Phonon by Gradium. Terms are on its page.', 'https://huggingface.co/gradium/phonon-31m-en'],
  ['React Native', 'MIT. Copyright Meta Platforms, Inc. and affiliates.', 'https://github.com/facebook/react-native'],
  ['Expo', 'MIT. Copyright 650 Industries, Inc.', 'https://github.com/expo/expo'],
  ['Reanimated, Worklets and Gesture Handler', 'MIT. Copyright Software Mansion.', 'https://github.com/software-mansion'],
  ['React Native SVG and Safe Area Context', 'MIT. Copyright Horcrux Chen, Th3rd Wave and contributors.', 'https://github.com/software-mansion/react-native-svg'],
  ['Zustand', 'MIT. Copyright Paul Henschel.', 'https://github.com/pmndrs/zustand'],
  ['OkHttp', 'Apache License 2.0. Copyright Square, Inc.', 'https://github.com/square/okhttp'],
];
function Licences() {
  return (
    <PageView title="Licences">
      {LICENCES.map(([n, w, url]) => <Row key={n} title={n} more={w} onPress={() => tell(Linking.openURL(url))} right={<Icon name="arrow-square-out" size={20} />} />)}
    </PageView>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, page: { ...StyleSheet.absoluteFillObject }, top: { flexDirection: 'row', alignItems: 'center', minHeight: 60, gap: 4 }, body: { alignSelf: 'center', paddingTop: 4 },
  say: { marginTop: 4, marginBottom: 8 }, pc: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, minHeight: 72 }, gap: { marginVertical: 12 },
  head: { marginTop: 32, marginBottom: 4 }, first: { marginTop: 4, marginBottom: 4 }, group: { marginTop: 24, marginBottom: 4 },
  level: { flexDirection: 'row', gap: 16 }, words: { paddingBottom: 26 }, rail: { width: 24, alignItems: 'center' }, rung: { width: 2, height: 6 }, stop: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginVertical: 2 },
  looks: { flexDirection: 'row', gap: 16, marginTop: 8 }, mini: { borderWidth: 3, borderRadius: 16, overflow: 'hidden' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }, cast: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', paddingVertical: 16 },
  one: { alignItems: 'center', gap: 6, minWidth: 92, minHeight: 116 }, model: { paddingBottom: 12 }, inset: { paddingLeft: 38 },
});
