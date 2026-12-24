/** What you say while you say it, and hands-free. The shell puts it on the Now paper or on the page. */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle } from 'react-native-reanimated';
import { slide, useHold } from './Bar';
import { engine, tell } from './engine';
import { useGuard } from './guard';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Level } from './Level';
import { Mascot } from './Mascot';
import { Reply } from './Reply';
import { current, say, useApp, useMood, useName, useNow, usePick } from './store';
import { T, useColors, useRoom } from './theme';
import { Knot } from './Turn';
import { Do, IconButton, Press } from './ui';
import { HANDS, left, older, span, stepWords } from './words';

const MAX = 120;
/** A recording is open that isn't hands-free's, or hands-free is unfolded: the words take over. */
export const useSpeaking = () => useApp(s => (s.talk && !s.hands.on) || (s.hands.on && !s.voiceFolded && !(s.ask && !s.ask.aside)));

/** `figure` draws the mascot beside the state, for a shell that has no desk above the words. */
export function VoicePage({ figure }: { figure?: boolean }) {
  const { margin } = useRoom();
  const s = usePick(a => ({ hands: a.hands, talk: a.talk, on: a.hands.on, ask: a.ask, old: older(a.link), unplugged: a.voice.unplugged, reading: a.voice.reading, line: current(a), own: a.own }));
  const { armed } = useHold();
  const { mood, words, now } = useMood();
  const c = useColors();
  const scroll = useRef<ScrollView>(null);
  const t = s.talk;
  const text = t?.text ?? '';
  const live = t?.state === 'live';
  const phase = s.hands.phase;
  const secs = t && t.since ? Math.max(0, (now - t.since) / 1000) : 0;
  const [quiet, setQuiet] = useState(false);
  useEffect(() => { setQuiet(false); const x = setTimeout(() => setQuiet(true), 6000); return () => clearTimeout(x); }, [text, live]);
  const working = s.on && (phase === 'working' || (!!s.own && !t));
  const title = armed ? 'Let go to cancel' : t?.state === 'starting' ? 'Starting microphone' : t?.state === 'finishing' ? 'Finishing your words' : t?.state === 'limit' ? 'Two minutes is the limit.'
    : live ? 'Listening' : working ? words : s.on ? HANDS[phase] : 'Listening';
  const more = t?.state === 'limit' ? 'Send it?' : t && !s.on ? hint(t.mode === 'locked', secs, quiet, !!text) : s.on ? handsHint(phase, live && MAX - secs <= 10) : '';
  const fade = useAnimatedStyle(() => ({ opacity: 1 + Math.max(-0.75, slide.value / 110) }));
  const step = working ? s.line?.steps.at(-1) : undefined;
  return (
    <View style={[at.fill, { paddingHorizontal: margin }]}>
      <View style={at.head}>
        {figure && <View style={at.figure}><Mascot mood={mood} height={56} /></View>}
        <View style={at.fill} accessibilityLiveRegion="polite">
          <T size="title" weight="bold" color={armed ? 'bad' : 'text'}>{title}</T>
          {!!s.ask && !!t && <Waiting />}
        </View>
        {!!t && !!t.since && t.state !== 'starting' && <T size="title" weight="medium" color={MAX - secs <= 10 ? 'warn' : 'second'} numbers>{span(Math.min(MAX, secs))}</T>}
        {s.on && <IconButton name="caret-down" label="Fold hands-free to a bar" onPress={() => useApp.setState({ voiceFolded: true })} />}
      </View>
      <Animated.View style={[at.fill, fade]}>
        <ScrollView ref={scroll} contentContainerStyle={at.words} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {t || phase === 'listening' || phase === 'starting' || phase === 'next' || phase === 'muted' || phase === 'link'
            ? <Said text={text} />
            : s.line && (
              <View>
                <T size="live" weight="semi">{s.line.text || 'What you said'}</T>
                {step && s.line.reply === '' && <View style={at.step}><Knot node="live" first last><T size="row" weight="bold">{stepWords(step)}</T></Knot></View>}
                {!!s.line.reply && <View style={at.step}><Reply id={s.line.id} text={s.line.reply} whole /></View>}
              </View>
            )}
        </ScrollView>
      </Animated.View>
      {s.unplugged && s.reading?.paused && (
        <View style={at.row}>
          <T size="second" weight="semi" style={at.fill}>Headphones disconnected. Reading paused.</T>
          <Do size="second" onPress={() => tell(engine().reading('resume'))}>Play on phone</Do>
        </View>
      )}
      {!!s.hands.sound && s.on && <Sound name={s.hands.sound} />}
      <Level on={!!live} color={c.paper ? c.accent : undefined} height={40} />
      {!!more && <T size="second" color="second" center style={at.more} accessibilityLiveRegion="polite">{more}</T>}
      {s.on && <Controls />}
    </View>
  );
}
function hint(locked: boolean, secs: number, quiet: boolean, any: boolean): string {
  if (secs >= MAX - 10) return '10 seconds left.';
  if (locked) return secs < 4 && !any ? "Locked. Tap Send when you're done." : quiet ? "Tap Send when you're done." : '';
  return 'Let go to send. Slide up to lock.';
}
function handsHint(phase: string, low: boolean): string {
  if (low) return '10 seconds left.';
  return phase === 'muted' ? 'Your PC hears nothing.' : phase === 'next' || phase === 'listening' ? 'Ends after 12 s of quiet.' : '';
}
/** Words that can still change are lighter than the ones before them. */
function Said({ text }: { text: string }) {
  const cut = Math.max(text.lastIndexOf(' ', text.length - 14), 0);
  if (!text) return <T size="live" color="second">Your words appear here</T>;
  return <T size="live" weight="medium" accessibilityLiveRegion="none">{text.slice(0, cut)}<T size="live" weight="medium" color="second">{text.slice(cut)}</T></T>;
}
function Waiting() {
  const now = useNow(1000);
  const s = usePick(a => ({ ask: a.ask, old: older(a.link) }));
  if (!s.ask) return null;
  return <T size="second" weight="semi" color="warn" numbers>{`Question waiting, ${left(s.ask, now, s.old).text.replace(' left', '')}`}</T>;
}
/** Which headphones have the sound, for three seconds after they change. */
function Sound({ name }: { name: string }) {
  const [on, set] = useState(true);
  useEffect(() => { set(true); const t = setTimeout(() => set(false), 3000); return () => clearTimeout(t); }, [name]);
  return on ? <Animated.View entering={FadeIn}><T size="second" weight="semi" center>{`Using ${name}`}</T></Animated.View> : null;
}

/** Mute, one big button, End. They never move; only what the big one does changes, and then it waits before it listens. */
export function Controls({ small }: { small?: boolean }) {
  const c = useColors();
  const name = useName();
  const s = usePick(a => ({ muted: a.hands.muted, phase: a.hands.phase, own: a.own, live: a.talk?.state === 'live', stopping: !!a.stopping }));
  const role = s.phase === 'speaking' ? 'now' : s.own ? 'stop' : s.live ? 'send' : 'none';
  const g = useGuard(role);
  const big: Record<typeof role, { icon: IconName; label: string }> = {
    now: { icon: 'microphone', label: 'Talk now' }, stop: { icon: 'stop', label: s.stopping ? 'Stopping' : 'Stop' }, send: { icon: 'paper-plane-right', label: 'Send now' }, none: { icon: 'microphone', label: s.muted ? 'Muted' : 'Your turn' },
  };
  const press = g.press(() => {
    if (role === 'now') tell(engine().talkNow().then(r => { if (r !== 'ok') say(name ? "Couldn't start listening." : ''); }));
    else if (role === 'stop') tell(engine().stop(s.own));
    else if (role === 'send') tell(engine().sendTalk(false));
  });
  const side = (icon: IconName, label: string, on: boolean, run: () => void) => (
    <Press label={label} on={on} onPress={run} style={at.side}>
      <View style={[at.disc, { backgroundColor: on ? c.text : c.quiet }]}><Icon name={icon} weight={on ? 2 : 0} color={on ? c.bg : c.text} /></View>
      <T size="second" weight="semi">{label}</T>
    </Press>
  );
  return (
    <View style={at.controls}>
      {side(s.muted ? 'microphone-slash' : 'microphone', s.muted ? 'Unmute' : 'Mute', s.muted, () => tell(engine().mute(!s.muted)))}
      {!small && (
        <Press label={big[role].label} off={role === 'none'} disabled={role === 'none' || s.stopping} {...press} style={at.big}>
          <View style={[at.main, { backgroundColor: c.talk, borderColor: c.ring }]}><Icon name={big[role].icon} size={32} weight={2} color={c.onTalk} /></View>
          <T size="second" weight="semi">{big[role].label}</T>
        </Press>
      )}
      {side('x', 'End', false, () => tell(engine().hands(false)))}
    </View>
  );
}
/** Hands-free folded over the button bar, so typing can go on. */
export function HandsBar() {
  const c = useColors();
  const { margin } = useRoom();
  const s = usePick(a => ({ on: a.hands.on && a.voiceFolded, phase: a.hands.phase }));
  if (!s.on) return null;
  return (
    <View style={[at.folded, { paddingLeft: margin, borderTopColor: c.hair }]}>
      <Press label={`Hands-free, ${HANDS[s.phase]}, open it`} onPress={() => useApp.setState({ voiceFolded: false })} style={at.open}>
        <Icon name="headphones" weight={2} color={c.accent} />
        <T weight="semi">Hands-free</T><T color="second" numberOfLines={1} style={at.shrink}>{HANDS[s.phase]}</T>
      </Press>
      <Do color="text" onPress={() => tell(engine().hands(false))}>End</Do>
    </View>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, head: { flexDirection: 'row', alignItems: 'center', minHeight: 60, gap: 12 }, figure: { marginRight: 12 }, words: { paddingTop: 8, paddingBottom: 16, flexGrow: 1 },
  step: { marginTop: 16 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12 }, more: { minHeight: 28, marginTop: 4 },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 28, paddingTop: 10, paddingBottom: 16 },
  side: { width: 76, alignItems: 'center', gap: 6 }, disc: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  big: { width: 96, alignItems: 'center', gap: 6 }, main: { width: 76, height: 76, borderRadius: 38, borderWidth: 0, alignItems: 'center', justifyContent: 'center' },
  folded: { minHeight: 52, flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth * 2, paddingRight: 14 }, open: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
