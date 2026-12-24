/** The miniature desk: what the PC is doing, told by the lamp, the monitor, the speaker and the mascot. Never by them alone. */
import { memo, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInUp, FadeOut, runOnJS, useAnimatedProps, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ICONS } from './icons.data';
import type { IconName } from './icons';
import { Mascot } from './Mascot';
import { level, say, setStill, spare, useApp, usePick } from './store';
import type { Mood } from './words';

/** The art is drawn 508 wide and 620 tall; every place on it below is in those units. */
export const PLATE = { w: 508, h: 620, floor: 552 };
const ART = { night: require('../assets/art/night.webp'), day: require('../assets/art/day.webp'), off: require('../assets/art/off.webp') };
/** What the foot of each picture ends in, for a pane taller than the picture. */
export const FLOOR = { night: '#051B2A', day: '#617F99', off: '#111D29' };
const FEET = { x: 277, y: 359, tall: 116 };

/** `run` false holds everything still, for a desk that is behind a folder. `above` is for one with wall showing over the picture. */
export const Desk = memo(function Desk({ width, dark, mood, tool = '', run = true, above = false }: { width: number; dark: boolean; mood: Mood; tool?: string; run?: boolean; above?: boolean }) {
  const k = width / PLATE.w;
  const reduced = useReducedMotion();
  const saver = useApp(s => s.system.saver && !s.still);
  const lighter = useApp(s => s.still || s.system.saver);
  // Not on the pages before the app is set up: nothing may lie over their one button.
  const ready = useApp(s => !!s.paired && s.chosen);
  useEffect(() => { if (saver && ready) spare(); }, [saver, ready]);
  const calm = reduced || lighter || !run;
  const s = usePick(a => {
    const fresh = a.inbox.items.filter(i => i.id > a.inbox.seen && !a.hidden.includes(i.id));
    return { print: fresh.some(i => i.kind === 'image'), letter: fresh.some(i => i.kind !== 'image') };
  });
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    setAsleep(false);
    if (mood !== 'idle') return;
    const t = setTimeout(() => setAsleep(true), 4 * 60_000);
    return () => clearTimeout(t);
  }, [mood]);
  const plate = dark ? 'night' : 'day';
  // The unlit desk lies ready over the lit one, so going dark never waits for a picture.
  const dim = useSharedValue(mood === 'off' ? 1 : mood === 'waking' ? 0.55 : 0);
  useEffect(() => { dim.value = withTiming(mood === 'off' ? 1 : mood === 'waking' ? 0.55 : 0, { duration: 260 }); }, [mood, dim]);
  const unlit = useAnimatedStyle(() => ({ opacity: dim.value }));
  const full = { width, height: PLATE.h * k };
  const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: x * k, top: y * k, width: w * k, height: h * k });
  return (
    <View style={full} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View key={plate} entering={FadeIn.duration(500)} exiting={FadeOut.delay(300).duration(300)} style={StyleSheet.absoluteFill}>
        <Plate src={ART[plate]} size={full} above={above} />
        <Ground color={FLOOR[plate]} style={at(0, 540, PLATE.w, 80)} />
      </Animated.View>
      {mood === 'asking' && (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={at(127, 200, 300, 210)}>
          <Svg width="100%" height="100%" viewBox="0 0 300 210">
            <Defs><RadialGradient id="pool" cx="50%" cy="50%" rx="50%" ry="50%"><Stop offset="0" stopColor="#FFC25A" stopOpacity={0.62} /><Stop offset="1" stopColor="#FFC25A" stopOpacity={0} /></RadialGradient></Defs>
            <Ellipse cx={150} cy={118} rx={150} ry={92} fill="url(#pool)" />
          </Svg>
        </Animated.View>
      )}
      {s.letter && <Animated.View entering={FadeInUp.duration(360)} exiting={FadeOut} style={at(140.75, 415.25, 86.5, 52.5)}><Image source={require('../assets/art/envelope.webp')} style={ui.fill} resizeMode="stretch" /></Animated.View>}
      {s.print && <Animated.View entering={FadeInUp.duration(360).delay(90)} exiting={FadeOut} style={at(212, 399.25, 86.5, 61.75)}><Image source={require('../assets/art/print.webp')} style={ui.fill} resizeMode="stretch" /></Animated.View>}
      <Animated.View style={[StyleSheet.absoluteFill, unlit]}>
        <Plate src={ART.off} size={full} above={above} />
        <Ground color={FLOOR.off} style={at(0, 540, PLATE.w, 80)} />
      </Animated.View>
      <View style={at(134, 176, 218, 143)}><Screen mood={mood} tool={tool} calm={calm} width={218 * k} /></View>
      {mood === 'aloud' && <View style={at(180, 100, 64, 72)}><Speaker calm={calm} width={64 * k} /></View>}
      <View style={{ position: 'absolute', left: (FEET.x - FEET.tall * 0.42) * k, top: (FEET.y - FEET.tall) * k, opacity: mood === 'off' ? 0.6 : mood === 'waking' ? 0.8 : 1 }}>
        <Mascot mood={mood} height={FEET.tall * k} asleep={asleep} />
      </View>
      {run && !calm && ready && <Fair />}
    </View>
  );
});

/** The picture, and its own reflection over it, so the wall goes on up behind the status bar when the scene stands lower. */
const Plate = ({ src, size, above }: { src: number; size: { width: number; height: number }; above: boolean }) => (
  <>
    {above && <Image source={src} fadeDuration={0} style={[size, { position: 'absolute', top: -size.height, transform: [{ scaleY: -1 }] }]} />}
    <Image source={src} fadeDuration={0} style={size} />
  </>
);
/** The last of the picture melts into the colour under it. */
const Ground = ({ color, style }: { color: string; style: object }) => (
  <View style={style}>
    <Svg width="100%" height="100%" viewBox="0 0 508 80" preserveAspectRatio="none">
      <Defs><LinearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity={0} /><Stop offset="0.24" stopColor={color} /><Stop offset="1" stopColor={color} /></LinearGradient></Defs>
      <Rect width={508} height={80} fill="url(#ground)" />
    </Svg>
  </View>
);

/** What a step works on, as one thing on the monitor. */
const OBJECT: [RegExp, IconName][] = [
  [/bash|shell|command|terminal|exec/i, 'terminal-window'], [/web|fetch|browser|search|navigate|url|page/i, 'globe'], [/note|remember|write|edit/i, 'note'],
  [/music|play|spotify|volume|media/i, 'music-note'], [/screen|image|picture|photo/i, 'image'], [/file|folder|read|glob|grep|download|copy|move/i, 'folder'],
];
export const objectOf = (tool: string): IconName => OBJECT.find(([r]) => r.test(tool))?.[1] ?? 'app-window';

const Wave = Animated.createAnimatedComponent(Path);
const Sweep = Animated.createAnimatedComponent(Rect);
const W = 218;
const H = 113;
/** The monitor's glass leans, so all that is on it is drawn flat and leaned over with one matrix. */
function Screen({ mood, tool, calm, width }: { mood: Mood; tool: string; calm: boolean; width: number }) {
  const t = useSharedValue(0);
  const moving = !calm && (mood === 'thinking' || mood === 'waking' || mood === 'away');
  useEffect(() => {
    cancelAnimation(t);
    t.value = 0;
    if (moving) t.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(t);
  }, [moving, t]);
  const sweep = useAnimatedProps(() => ({ x: 14 + t.value * (W - 28 - 54) }));
  const wave = useAnimatedProps(() => {
    let d = '';
    for (let i = 0; i < 13; i++) {
      const r = 3 + level.value * 34 * (1 - Math.abs(i - 6) / 9) * (i % 2 ? 0.7 : 1);
      d += `M${49 + i * 10} ${(H / 2 - r).toFixed(1)}V${(H / 2 + r).toFixed(1)}`;
    }
    return { d };
  });
  if (mood === 'idle' || mood === 'off' || mood === 'speaking' || mood === 'aloud') return null;
  const icon = objectOf(tool);
  return (
    <Svg width={width} height={width * 143 / W} viewBox={`134 176 ${W} 143`}>
      <G transform={[1, -30 / W, 0, 1, 134, 206]}>
        <Rect width={W} height={H} fill={mood === 'asking' ? '#04101D' : '#071625'} opacity={mood === 'asking' ? 0.66 : mood === 'error' || mood === 'done' ? 0.35 : 0.58} />
        {mood === 'listening' && <Wave animatedProps={wave} stroke="#FFD9A0" strokeWidth={5} strokeLinecap="round" fill="none" />}
        {(mood === 'thinking' || mood === 'waking' || mood === 'away') && (
          <>
            <Rect x={14} y={H / 2 - 2} width={W - 28} height={4} rx={2} fill="#FFFFFF" opacity={0.16} />
            <Sweep animatedProps={sweep} y={H / 2 - 2} width={54} height={4} rx={2} fill={mood === 'thinking' ? '#FFD9A0' : '#B9C6CF'} />
          </>
        )}
        {mood === 'working' && (
          <>
            <Rect x={52} y={17} width={114} height={80} rx={6} fill="#F6E6D4" />
            <Rect x={52} y={17} width={114} height={13} rx={6} fill="#E3CDB4" />
            <G transform="translate(87 37) scale(0.17)"><Path d={ICONS[icon][2]} fill="#C83A1A" /></G>
          </>
        )}
        {mood === 'done' && <G transform="translate(77 24) scale(0.25)"><Path d={ICONS['check-circle'][2]} fill="#B9E361" /></G>}
        {mood === 'error' && <Path d={`M${W} ${H}V${H - 44}L${W - 44} ${H}Z`} fill="#E0483A" />}
      </G>
    </Svg>
  );
}
/** The PC speaks through the box on the shelf: rings move off its cone. */
function Speaker({ calm, width }: { calm: boolean; width: number }) {
  const t = useSharedValue(calm ? 0.4 : 0);
  useEffect(() => {
    if (!calm) t.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(t);
  }, [calm, t]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ scale: 0.45 + t.value * 0.75 }] }));
  return (
    <Animated.View style={[{ width, height: width * 72 / 64 }, ring]}>
      <Svg width="100%" height="100%" viewBox="0 0 64 72"><Ellipse cx={31} cy={42} rx={22} ry={24} fill="none" stroke="#FFC25A" strokeWidth={3} /></Svg>
    </Animated.View>
  );
}

/** Watches the first seconds the desk moves. A phone that can't keep up gets the still one, and is told once. */
export const fair = { watch: true };
function slow() {
  if (!fair.watch) return;
  fair.watch = false;
  setStill(true);
  say('Using a lighter desk to save power.', { label: 'Undo', run: () => setStill(false) });
}
const enough = () => { fair.watch = false; };
function Fair() {
  const n = useSharedValue(0);
  const from = useSharedValue(0);
  const over = useSharedValue(false);
  const [on] = useState(fair.watch);
  const frame = useFrameCallback(f => {
    const gap = f.timeSincePreviousFrame ?? 0;
    // A pause is the app being away or a screen being built, not a slow phone.
    if (gap > 250 || !from.value) { from.value = f.timeSinceFirstFrame || 1; n.value = 0; return; }
    n.value += 1;
    const spent = f.timeSinceFirstFrame - from.value;
    if (spent < 3000) return;
    if (over.value) return;
    over.value = true;
    runOnJS(spent / n.value > 24 ? slow : enough)();
  }, false);
  useEffect(() => {
    if (!on) return;
    const a = setTimeout(() => frame.setActive(true), 2000);
    const b = setInterval(() => { if (!fair.watch) { frame.setActive(false); clearInterval(b); } }, 1000);
    return () => { clearTimeout(a); clearInterval(b); frame.setActive(false); };
  }, [on, frame]);
  return null;
}
const ui = StyleSheet.create({ fill: { width: '100%', height: '100%' } });
