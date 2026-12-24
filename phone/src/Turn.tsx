/** One request as a line: what was asked, each step, how it ended and what came back. */
import { memo, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Line as Stroke } from 'react-native-svg';
import type { Line, Step } from './engine';
import { Appear } from './fade';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Attached } from './Items';
import { Mascot } from './Mascot';
import { Reply, ReplyActions } from './Reply';
import { act, push, useApp, usePick } from './store';
import { T, useColors, useRoom } from './theme';
import { Do, Press } from './ui';
import { ACT, askEnd, clock, doing, end, mood, older, plural, span, stepTime, stepWords } from './words';
import type { Act, End, Mood } from './words';

type Dot = End['node'];
/** The mark on the line. Filled is done, a ring is waiting, "?" is unsure, and the live one glows. */
export function Node({ kind }: { kind: Dot }) {
  const c = useColors();
  const still = useReducedMotion();
  const calm = useApp(s => s.still || s.system.saver) || still;
  const a = useSharedValue(0);
  const live = kind === 'live';
  useEffect(() => {
    if (live && !calm) a.value = withRepeat(withTiming(1, { duration: 1100 }), -1, true);
    else a.value = 0.5;
    return () => cancelAnimation(a);
  }, [a, live, calm]);
  const glow = useAnimatedStyle(() => ({ opacity: 0.25 + a.value * 0.35, transform: [{ scale: 0.9 + a.value * 0.35 }] }));
  const color = c.paper === 'conversation' || c.paper === 'inbox' ? c.text : c.talk;
  if (live) return (
    <View style={at.box}>
      <Animated.View style={[at.glow, { backgroundColor: c.paper || c.dark ? '#FF8A3D' : color }, glow]} />
      <View style={[at.dot, { backgroundColor: color, borderColor: c.paper ? '#FFF4E6' : c.bg, borderWidth: 2.5, width: 18, height: 18 }]} />
    </View>
  );
  if (kind === 'dashed') return <View style={[at.box, at.dot, at.ask, { borderColor: c.warn, backgroundColor: c.bg }]}><T size="small" weight="bold" color="warn" style={at.q}>?</T></View>;
  if (kind === 'cross' || kind === 'red') return (
    <View style={[at.box, at.dot, at.ask, { backgroundColor: c.bad, borderColor: c.bad }]}><Icon name="x" size={12} weight={1} color={c.bg} /></View>
  );
  return <View style={at.box}><View style={[at.dot, { borderColor: color, borderWidth: 2.5, backgroundColor: kind === 'solid' ? color : c.bg }]} /></View>;
}

/** A row on the line. The line runs from node to node, and is dashed where nobody knows what happened. */
export function Knot({ node, mark, children, first, last, unsure, gutter = 34, label }: {
  node?: Dot; mark?: ReactNode; children: ReactNode; first?: boolean; last?: boolean; unsure?: boolean; gutter?: number; label?: string;
}) {
  const c = useColors();
  const [h, setH] = useState(0);
  const color = c.paper === 'conversation' || c.paper === 'inbox' ? c.text : c.talk;
  // Room for the mascot at the end moves the whole line in, so it stands on it.
  const mid = gutter > 40 ? 24 : 13;
  return (
    <View style={at.knot} onLayout={e => setH(e.nativeEvent.layout.height)} accessible={!!label} accessibilityLabel={label}>
      <View style={{ width: gutter }}>
        {h > 0 && !(first && last) && (
          <Svg width={mid + 13} height={h} style={StyleSheet.absoluteFill} accessible={false}>
            <Stroke x1={mid} x2={mid} y1={first ? 13 : 0} y2={last ? 13 : h} stroke={color} strokeWidth={2.5} strokeDasharray={unsure ? '5 5' : undefined} />
          </Svg>
        )}
        {mark ?? (node && <View style={{ marginLeft: mid - 13 }}><Node kind={node} /></View>)}
      </View>
      <View style={at.fill}>{children}</View>
    </View>
  );
}

const ICON: Record<Act, IconName> = {
  again: 'arrows-clockwise', anyway: 'arrows-clockwise', edit: 'pencil-simple', reask: 'arrows-clockwise', wait: 'check-circle',
  now: 'paper-plane-right', delete: 'trash', check: 'arrows-clockwise',
};
const seen = new Set<string>();

function StepRow({ step, line, n, of, first, last, gutter, simple, mark }: { step: Step; line: Line; n: number; of: number; first: boolean; last: boolean; gutter: number; simple: boolean; mark?: ReactNode }) {
  const still = useReducedMotion();
  const key = `${line.id}/${n}/${step.at}`;
  const [fresh] = useState(() => { const f = !seen.has(key); seen.add(key); return f && step.how === 'running'; });
  const running = step.how === 'running';
  const node: Dot = running ? 'live' : step.how === 'failed' ? 'red' : step.how === 'asked' ? 'hollow' : 'solid';
  const time = stepTime(step, line);
  const words = stepWords(step);
  return (
    <Appear ms={fresh && !still ? 240 : 0} from={fresh && !still ? 25 : 0}>
      <Knot node={node} mark={mark} first={first} last={last} gutter={gutter} label={`Step ${n} of ${of}, ${words}, ${running ? 'running' : step.how === 'failed' ? 'failed' : 'done'}`}>
        <View style={[at.step, simple && at.stack, !!mark && at.beside]}>
          <T size="row" weight={running || simple ? 'bold' : 'regular'} color={mark ? 'accent' : 'text'} style={simple ? undefined : at.fill}>{words}</T>
          {!!time && <T size="second" color="second" numbers style={simple ? undefined : at.time}>{time}</T>}
        </View>
      </Knot>
    </Appear>
  );
}

/** `main` is the one on Now: it is larger, and in Simple the mascot stands at its end. */
export const Turn = memo(function Turn({ line, now, main }: { line: Line; now: number; main?: boolean }) {
  const s = usePick(a => ({
    pc: a.paired?.name || 'your PC', link: a.link, stopAt: a.stopping?.id === line.id ? a.stopping.at : undefined, state: a.pc, own: a.own,
    ask: a.ask, simple: a.look === 'simple', talk: a.talk, hands: a.hands, reading: a.voice.reading?.id === line.id,
    voice: a.voice.status, aloud: a.prefs.readAloud,
  }));
  const { huge } = useRoom();
  const [open, setOpen] = useState(false);
  const connected = s.link.kind === 'connected';
  const mine = s.own === line.id;
  const e = end(line, { pc: s.pc, connected, now, stopAt: s.stopAt, asking: !!s.ask && line.asks.some(a => a.ask === s.ask!.ask) });
  const running = line.steps.some(p => p.how === 'running') && e.live;
  const face: Mood = mood({ link: s.link, pc: s.state, own: s.own, ask: s.ask, talk: s.talk, hands: s.hands, reading: s.reading, line, now });
  // The state in the PC's words while it is this request's turn, how it ended after that.
  const words = e.live && line.how === 'sent' && mine && (face === 'thinking' || face === 'working' || face === 'asking' || face === 'aloud')
    ? doing({ link: s.link, pc: s.state, own: s.own, ask: s.ask, talk: s.talk, hands: s.hands, reading: false, line, now }) : e.title;
  const steps = main && e.live ? true : open;
  const count = line.steps.length;
  const took = line.endAt > line.at ? span((line.endAt - line.at) / 1000) : '';
  const rows = [
    ...line.steps.map(step => ({ at: step.at, step, ask: undefined })),
    ...line.asks.filter(a => a.how && a.how !== 'open').map(ask => ({ at: ask.at, step: undefined, ask })),
  ].sort((a, b) => a.at - b.at);
  const mascot = main && s.simple && !huge;
  const gutter = mascot ? 58 : 34;
  // A short answer stands beside the mascot. A long one needs the width of the page.
  const beside = mascot && !e.live && !words && !!line.reply && line.reply.length <= 200 && !/\n|```/.test(line.reply);
  const tail = !running && (!!words || mascot);
  const shown = steps ? rows : [];
  const fold = !steps && count > 0;
  const total = shown.length + (fold ? 1 : 0) + (tail ? 1 : 0);
  const unsure = e.node === 'dashed' || (line.how === 'sent' && s.link.kind !== 'connected' && s.link.lostAt !== null && now - s.link.lostAt > 3000);
  let i = 0;
  return (
    <View style={at.turn}>
      <Press disabled={!count || (main && e.live)} onPress={() => setOpen(!open)} style={at.asked} role={count ? 'button' : 'text'}
        label={`${line.source === 'desk' ? 'Asked at the desk' : 'You asked'}, ${line.text || 'by voice'}, ${clock(line.at)}`}>
        <T size={main ? 'request' : 'row'} weight="bold" selectable={!count}>{line.text || (line.source === 'voice' || line.source === 'handsfree' ? 'Something you said' : 'A request')}</T>
        <View style={at.meta}>
          {line.source !== 'typed' && <Icon size={16} name={line.source === 'desk' ? 'desktop-tower' : line.source === 'share' ? 'share-network' : line.source === 'handsfree' ? 'headphones' : 'microphone'} />}
          <T size="second" color="second">{line.source === 'desk' ? `Asked at the desk, ${clock(line.at)}` : clock(line.at)}</T>
        </View>
      </Press>
      {total > 0 && (
        <View style={at.rail}>
          {shown.map(r => {
            const n = i++;
            return r.step
              ? <StepRow key={`s${r.at}${n}`} step={r.step} line={line} n={line.steps.indexOf(r.step) + 1} of={count} first={n === 0} last={n === total - 1} gutter={gutter} simple={s.simple}
                  mark={mascot && n === total - 1 && r.step.how === 'running' ? <Mascot mood={face} height={56} /> : undefined} />
              : <Knot key={`a${r.ask!.ask}`} node={r.ask!.how === 'yes' ? 'solid' : 'hollow'} first={n === 0} last={n === total - 1} gutter={gutter}>
                  <View style={at.step}><T size="row" weight="semi" style={at.fill}>{`${askEnd(r.ask!.how, r.ask!.by)}, ${clock(r.ask!.at)}.${r.ask!.how === 'yes' && r.ask!.by === 'me' && e.live ? ' Carrying on.' : ''}`}</T></View>
                </Knot>;
          })}
          {fold && (
            <Knot node="solid" first last={!tail} gutter={gutter}>
              <Press onPress={() => setOpen(true)} style={at.step} label={`${plural(count, 'step')}, show them`}>
                <T size="row" color="second" numbers>{[plural(count, 'step'), took].filter(Boolean).join(', ')}</T><Icon name="caret-down" size={16} />
              </Press>
            </Knot>
          )}
          {tail && (
            <Knot node={e.node} mark={mascot ? <Mascot mood={e.node === 'dashed' ? 'asking' : e.node === 'red' ? 'error' : face} height={56} /> : undefined}
              first={i === 0 && !fold} last unsure={unsure} gutter={gutter}>
              <View style={[at.end, mascot && at.beside]} accessibilityLiveRegion={main ? 'polite' : 'none'}>
                {!!words && <T size={main ? 'live' : 'row'} weight="semi" numbers color={e.tone === 'plain' ? 'text' : e.tone}>{words}</T>}
                {!!e.more && <T color="second">{e.more}</T>}
                {beside && <Reply id={line.id} text={line.reply} whole />}
              </View>
            </Knot>
          )}
        </View>
      )}
      {open && !e.live && <Do icon="caret-up" color="text" onPress={() => setOpen(false)}>Hide steps</Do>}
      {e.acts.length > 0 && (
        <View style={at.acts}>{e.acts.map(a => <Do key={a} icon={ICON[a]} onPress={() => act(line, a)}>{ACT[a]}</Do>)}</View>
      )}
      {!!line.reply && (
        <View style={at.reply}>
          {!beside && <Reply id={line.id} text={line.reply} whole={main} />}
          {!e.live && <ReplyActions id={line.id} text={line.reply} />}
        </View>
      )}
      {line.files.length > 0 && <Attached ids={line.files} />}
      {main && !!line.reply && !e.live && <Notes line={line} pc={s.pc} />}
    </View>
  );
});
/** Small print under a finished reply: who answered, and why it wasn't read. */
function Notes({ line, pc }: { line: Line; pc: string }) {
  const s = usePick(a => ({ voice: a.pc.voice, on: a.link.kind === 'connected', old: older(a.link), aloud: a.prefs.readAloud, silent: a.voice.silent }));
  return (
    <>
      {line.model === 'codex' && <Press onPress={() => push('brain')} style={at.note}><T size="second" color="second">Codex is answering while Claude is unavailable.</T></Press>}
      {s.on && !s.old && !s.voice && <View style={at.note}><T size="second" color="second">{`${pc} replies in text. You can still talk.`}</T></View>}
      {s.aloud && !!s.silent && (
        <Press onPress={() => push('voice')} style={at.note}>
          <T size="second" color="second">{s.silent === 'loading' ? 'Voice is loading. This reply is text only.' : 'This phone has no voice installed.'}</T>
        </Press>
      )}
    </>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, turn: { alignSelf: 'stretch' }, asked: { alignSelf: 'stretch' }, meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  rail: { marginTop: 14 }, knot: { flexDirection: 'row' }, step: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 1, paddingBottom: 18 },
  stack: { flexDirection: 'column', alignItems: 'flex-start', gap: 0, paddingBottom: 14 }, time: { minWidth: 44, textAlign: 'right' },
  end: { paddingBottom: 6, gap: 2, marginTop: -2 }, beside: { minHeight: 58, justifyContent: 'center' },
  acts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, marginTop: 2 }, reply: { marginTop: 14 }, note: { minHeight: 32, justifyContent: 'center' },
  box: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }, dot: { width: 14, height: 14, borderRadius: 13 },
  ask: { width: 22, height: 22, margin: 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' }, q: { lineHeight: 17 },
  glow: { position: 'absolute', width: 26, height: 26, borderRadius: 13 },
});
