/** Now: the request that is running, or the last one, and whatever needs to be said about the link. */
import { memo, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, ScrollView, StyleSheet, View } from 'react-native';
import { AskBar } from './Ask';
import { Bar, whyNot } from './Bar';
import { engine, tell } from './engine';
import { Icon } from './icons';
import type { IconName } from './icons';
import { act, busyElsewhere, current, fill, handsFree, openSheet, push, setTold, useApp, useMood, useName, useNow, usePick } from './store';
import { T, useColors, useRoom } from './theme';
import type { TProps } from './theme';
import { Mascot } from './Mascot';
import { Node, Turn } from './Turn';
import { Do, Hair, IconButton, Press } from './ui';
import { HandsBar } from './Voice';
import { ACT, busy, end, handsEnded, older, plural, span, stepWords, wire } from './words';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Scroll } from './scroll';

export const Now = memo(function Now({ on, scroll }: { on: boolean; scroll: Scroll }) {
  const { margin } = useRoom();
  const { line, live } = usePick(s => { const l = current(s); return { line: l, live: !!l && (l.id === s.own || !!s.own) }; });
  const now = useNow(live ? 1000 : 15_000, on);
  const ref = useRef<ScrollView>(null);
  const id = line?.id;
  const was = useRef(id);
  useEffect(() => { if (was.current !== id) ref.current?.scrollTo({ y: 0, animated: false }); was.current = id; }, [id]);
  return (
    <ScrollView ref={ref} {...scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[at.page, { paddingHorizontal: margin }]}>
      <Told />
      {line ? <Turn line={line} now={now} main /> : <Examples />}
    </ScrollView>
  );
});

const TRY = ["What's on my screen?", 'Find the PDF I downloaded today', 'Pause the music'];
export function Examples({ short }: { short?: boolean }) {
  // Until what was said before has been read, the room is kept and nothing is claimed.
  const read = useApp(s => !s.older || s.ids.length > 0);
  const simple = useApp(s => s.look === 'simple');
  return (
    <View style={!read && at.unread} pointerEvents={read ? 'auto' : 'none'} importantForAccessibility={read ? 'auto' : 'no-hide-descendants'}>
      {simple && <Ready />}
      <T size={short || simple ? 'row' : 'title'} weight="semi" color={short || simple ? 'second' : 'text'} style={short ? undefined : at.gap}>Try one:</T>
      {TRY.map((t, i) => (
        <View key={t}>
          {i > 0 && <Hair />}
          <Press label={`${t} Puts it in the field`} onPress={() => fill(t)} style={[at.example, short && at.tight]}>
            <T size="row" weight="medium" style={at.fill}>{t}</T><Icon name="arrow-up" size={20} />
          </Press>
        </View>
      ))}
    </View>
  );
}

/** The mascot and how things stand, on Simple's page while there is no request for it to stand by. */
function Ready() {
  const { mood, words } = useMood();
  return (
    <View style={at.ready}>
      <Mascot mood={mood} height={64} />
      <T size="title" weight="bold" style={at.fill}>{words}</T>
    </View>
  );
}

/** Now while its folder is down: what was asked and how it stands, in the room there is. */
export function NowShort() {
  const s = usePick(a => ({ line: current(a), pc: a.paired?.name || 'your PC', on: a.link.kind === 'connected', stopAt: a.stopping?.at, ask: a.ask }));
  const { mood, words, now } = useMood();
  const { line } = s;
  if (!line) return <Examples short />;
  const e = end(line, { pc: s.pc, connected: s.on, now, stopAt: s.stopAt, asking: !!s.ask });
  const step = line.steps.findLast(p => p.how === 'running');
  const title = e.live ? (step ? stepWords(step) : line.how === 'sent' && mood !== 'idle' ? words : e.title) : e.title || line.reply.replace(/[#*`_>]/g, '').replace(/\s+/g, ' ').trim() || 'Done.';
  const took = !e.live && line.endAt > line.at ? span((line.endAt - line.at) / 1000) : '';
  const tone: TProps['color'] = e.tone === 'plain' || (e.tone === 'good' && !!line.reply) ? 'text' : e.tone;
  return (
    <View>
      <View accessibilityLiveRegion="polite" accessible accessibilityLabel={`${line.text || 'By voice'}. ${title}`}>
      <T size="second" weight="semi" color="second" numberOfLines={1}>{line.text || 'By voice'}</T>
      <View style={at.short}>
        {e.live || e.node !== 'solid' ? <Node kind={e.live ? 'live' : e.node} /> : <Icon name="check-circle" weight={2} />}
        <T size="row" weight="semi" color={tone} numberOfLines={e.live ? 2 : 3} style={at.fill}>{title}</T>
        {!!took && <T size="second" color="second" numbers>{took}</T>}
      </View>
      {e.live && line.steps.length > 1 && <T size="second" color="second" style={at.count}>{plural(line.steps.length, 'step')}</T>}
      </View>
      {e.acts.length > 0 && <View style={at.acts}>{e.acts.slice(0, 2).map(a => <Do key={a} onPress={() => act(line, a)}>{ACT[a]}</Do>)}</View>}
    </View>
  );
}

/** One thing worth saying, with what can be done about it. It stays until it stops being true or is closed. */
function Notice({ icon, title, more, acts, tone = 'text', onClose }: {
  icon?: IconName; title: string; more?: string; acts?: [string, () => void][]; tone?: 'text' | 'warn' | 'bad'; onClose?: () => void;
}) {
  const c = useColors();
  return (
    <View style={at.notice} accessibilityLiveRegion="polite">
      {icon && <View style={at.sign}><Icon name={icon} size={22} color={c[tone]} /></View>}
      <View style={at.fill}>
        <T weight="semi" color={tone}>{title}</T>
        {!!more && <T size="second" color="second">{more}</T>}
        {!!acts?.length && <View style={at.acts}>{acts.map(([label, run]) => <Do key={label} onPress={run}>{label}</Do>)}</View>}
      </View>
      {onClose && <IconButton name="x" size={18} label="Close" onPress={onClose} />}
    </View>
  );
}
/** At the top of Now, once each: what happened while nobody looked. */
function Told() {
  const name = useName();
  const s = usePick(a => ({
    cut: a.system.cut, restarted: a.link.restarted, on: a.link.kind === 'connected', notify: a.system.notify, asks: a.system.asksNotify, told: a.told,
    long: a.ids.some(i => { const l = a.lines[i]; return l && l.source !== 'desk' && l.endAt - l.at > 10_000; }), own: a.own,
  }));
  const [shut, setShut] = useState(false);
  useEffect(() => { if (!s.restarted) setShut(false); }, [s.restarted]);
  return (
    <>
      {s.cut && <Notice icon="battery-high" title={s.on ? "You're caught up." : 'The connection closed while you were away. Catching up.'}
        more={s.on ? 'Android closed the connection while you were away.' : undefined} acts={[['Battery settings', () => tell(engine().settings('battery'))]]} onClose={() => tell(engine().cutSeen())} />}
      {s.restarted && s.on && !shut && <Notice icon="arrows-clockwise" title={`Auren restarted on ${name}.`} onClose={() => setShut(true)} />}
      {s.long && !s.told && !s.notify && (
        <Notice icon="bell" title="Leave the app and Auren can tell you when it's done or needs an answer."
          acts={[['Turn on', () => { setTold(); tell(askNotify()); }], ['Not now', setTold]]} />
      )}
    </>
  );
}
/** Android's own question where it still asks it, its settings where it doesn't. */
export async function askNotify() {
  if (useApp.getState().system.asksNotify) {
    const r = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as never);
    if (r === 'never_ask_again') await engine().settings('notifications');
  } else await engine().settings('notifications');
  await engine().look();
}

/** Over the button bar on every page: the link, who else has Auren, hands-free's end, and trouble. */
function Rows() {
  const c = useColors();
  const { margin } = useRoom();
  const name = useName();
  const now = useNow(1000);
  const s = usePick(a => ({ link: a.link, pc: a.pc, busy: busyElsewhere(a), ended: a.hands.ended, on: a.hands.on, broken: a.broken, own: a.own, talk: !!a.talk, why: whyNot(a), up: a.raised || a.look === 'simple' }));
  const k = s.link.kind;
  const w = wire(s.link, name, now);
  const over = handsEnded(s.ended, name);
  let row = null;
  if (s.broken) row = <Notice icon="warning" tone="bad" title="Something went wrong. Your draft is still here." acts={[['Try again', () => useApp.setState({ broken: false })]]} />;
  else if (k === 'revoked') row = <Notice icon="wifi-slash" tone="bad" title={w.long} acts={[['Pair again', () => push('pair:show')], ['Clear this phone', () => openSheet({ kind: 'unpair' })]]} />;
  else if (k === 'identity') row = <Notice icon="warning" tone="bad" title={w.long} more={w.more} acts={[['Pair again', () => push('pair:show')], ['See details', () => openSheet({ kind: 'cert' })]]} />;
  else if (k === 'nonet') row = <Notice icon="wifi-slash" title={w.long} acts={[['Network settings', () => tell(engine().settings('wifi'))]]} />;
  else if (k === 'refused' || k === 'unreachable') row = (
    <Notice icon="wifi-slash" title={w.long.replace(/\.$/, '')} more={k === 'unreachable' ? 'It may be asleep. Trying again.' : 'Phone access may be off there.'}
      acts={[['Try now', () => tell(engine().retry())], ['Details', () => openSheet({ kind: 'link' })]]} />
  );
  else if (k === 'connecting' && s.own && s.link.lostAt !== null && now - s.link.lostAt > 3000) row = <Notice icon="wifi-slash" title="Connection lost." more="Your PC may still be working on it." />;
  else if (over) row = (
    <Notice icon="headphones" title={over.text} onClose={() => tell(engine().handsSeen())}
      acts={[...(over.again && !s.why ? [['Start again', () => tell(handsFree())] as [string, () => void]] : []), ...(over.battery ? [['Battery settings', () => tell(engine().settings('battery'))] as [string, () => void]] : [])]} />
  );
  else if (s.busy) {
    const b = busy(s.pc);
    row = <Notice icon={b.desk ? 'desk' : 'device-mobile'} title={b.title} more={b.desk && s.up ? s.pc.request : undefined} acts={b.desk && !older(s.link) ? [['Stop it', () => openSheet({ kind: 'stopDesk' })]] : undefined} />;
  } else if (k === 'connected' && s.pc.state === 'speaking' && !s.own && !s.talk) row = (
    <Notice icon="speaker-high" title={s.pc.silent ? `Showing a reply on ${name}` : `Speaking on ${name}`} acts={[['Stop speaking', () => tell(engine().stop('desk'))]]} />
  );
  // It comes into view once the folders have made room for it.
  return row && <Animated.View entering={FadeIn.delay(180).duration(140)} style={[at.rows, { paddingHorizontal: margin, borderTopColor: c.hair }]}>{row}</Animated.View>;
}
/** Everything at the foot of a page, in the order it matters. */
export function Foot({ typing }: { typing: boolean }) {
  const talking = useApp(s => !!s.talk && !s.hands.on);
  return (
    <View>
      {!typing && !talking && <Rows />}
      {!talking && <AskBar />}
      {!talking && <HandsBar />}
      <Bar />
    </View>
  );
}

const at = StyleSheet.create({
  page: { paddingTop: 8, paddingBottom: 28 }, unread: { opacity: 0 }, fill: { flex: 1 }, gap: { marginBottom: 6 }, ready: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  example: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }, tight: { minHeight: 48 },
  short: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 }, count: { marginLeft: 36, marginTop: 2 }, acts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10 }, sign: { paddingTop: 2 }, rows: { borderTopWidth: StyleSheet.hairlineWidth * 2 },
});
