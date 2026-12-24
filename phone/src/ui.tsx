/** The parts both looks are made of. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolateColor, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appear } from './fade';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Plain, T, useColors, useRoom } from './theme';
import type { TProps } from './theme';

/** Something to press, at least 48 dp, that dips a little under the finger and shows a ring for a keyboard. A `wash` colours in behind it instead. */
export function Press({ children, style, label, on, off, role = 'button', slop, wash, ...rest }: Omit<PressableProps, 'children' | 'style' | 'role'> & {
  children: ReactNode; style?: StyleProp<ViewStyle>; label?: string; on?: boolean; off?: boolean; role?: PressableProps['accessibilityRole']; slop?: number; wash?: boolean;
}) {
  const c = useColors();
  const [ring, setRing] = useState(false);
  return (
    <Pressable
      accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ selected: on, disabled: off, checked: role === 'radio' || role === 'switch' ? on : undefined }}
      hitSlop={slop} onFocus={() => setRing(true)} onBlur={() => setRing(false)} {...rest}
      style={({ pressed }) => [style, wash && pressed ? { backgroundColor: c.quiet } : { opacity: off ? 0.4 : pressed ? 0.62 : 1 }, ring && { outlineColor: c.text, outlineWidth: 3, outlineOffset: 2, outlineStyle: 'solid' }]}
    >
      {children}
    </Pressable>
  );
}

export function Button({ children, onPress, kind = 'main', icon, off, busy, style, label }: {
  children: string; onPress: () => void; kind?: 'main' | 'quiet' | 'bad'; icon?: IconName; off?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>; label?: string;
}) {
  const c = useColors();
  const bg = kind === 'main' ? c.talk : kind === 'bad' ? (c.dark ? '#7E2620' : '#A62424') : c.quiet;
  const fg = kind === 'main' ? c.onTalk : kind === 'bad' ? '#FFFFFF' : c.text;
  return (
    <Press label={label ?? children} off={off} disabled={off || busy} onPress={onPress} style={[s.button, { backgroundColor: bg }, style]}>
      {busy ? <Spin color={fg} /> : icon && <Icon name={icon} size={22} color={fg} weight={1} />}
      <T size="button" weight="semi" tint={fg} center style={s.shrink}>{children}</T>
    </Press>
  );
}
/** An action made of words, with an optional icon. On paper that can't take a colour it is underlined. */
export function Do({ children, onPress, icon, color = 'accent', off, style, size = 'button' }: {
  children: string; onPress: () => void; icon?: IconName; color?: 'accent' | 'text' | 'bad'; off?: boolean; style?: StyleProp<ViewStyle>; size?: TProps['size'];
}) {
  const c = useColors();
  const line = !icon && color !== 'text' && (c.paper === 'conversation' || c.paper === 'inbox');
  return (
    <Press label={children} off={off} disabled={off} onPress={onPress} style={[s.do, style]}>
      {icon && <Icon name={icon} size={21} color={c[color]} />}
      <T size={size} weight="semi" color={color} style={[s.shrink, line && s.under]}>{children}</T>
    </Press>
  );
}
export function IconButton({ name, label, onPress, weight, color, size = 24, off, on, dot }: {
  name: IconName; label: string; onPress: () => void; weight?: 0 | 1 | 2; color?: string; size?: number; off?: boolean; on?: boolean; dot?: boolean;
}) {
  const c = useColors();
  return (
    <Press label={label} onPress={onPress} off={off} disabled={off} on={on} style={s.icon}>
      <Icon name={name} size={size} weight={weight} color={color} />
      {dot && <View style={[s.dot, { backgroundColor: c.accent, borderColor: c.bg }]} />}
    </Press>
  );
}
export const Hair = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[s.hair, { backgroundColor: useColors().hair }, style]} />;

/** One line of a list: a title, its value or what it means, and what is on the right. */
export function Row({ title, more, value, icon, tint, right, onPress, color, on, role, busy, note, label }: {
  title: string; more?: string; value?: string; icon?: IconName; tint?: string; right?: ReactNode; onPress?: () => void; color?: TProps['color']; on?: boolean;
  role?: PressableProps['accessibilityRole']; busy?: boolean; note?: string; label?: string;
}) {
  const c = useColors();
  const { huge } = useRoom();
  const body = (
    <>
      {icon && <Icon name={icon} color={tint ?? c[color ?? 'text']} />}
      <View style={s.fill}>
        <T size="row" weight="semi" color={color}>{title}</T>
        {!!more && <T size="second" color="second" style={s.gap2}>{more}</T>}
        {huge && !!value && <T size="second" color="second">{value}</T>}
        {!!note && <T size="second" color="bad" style={s.gap2}>{note}</T>}
      </View>
      {!huge && !!value && <T size="row" color="second" style={s.value}>{value}</T>}
      {busy ? <Spin color={c.second} /> : right}
    </>
  );
  return onPress
    ? <Press wash onPress={onPress} on={on} role={role} label={label ?? [title, value, more, note].filter(Boolean).join(', ')} style={[s.row, s.wash]}>{body}</Press>
    : <View style={s.row} accessible={!right} accessibilityLabel={label}>{body}</View>;
}
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  const c = useColors();
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.value = withTiming(on ? 1 : 0, { duration: 160 }); }, [on, x]);
  const knob = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(x.value, [0, 1], [c.second, c.bg]), transform: [{ translateX: x.value * 20 }, { scale: 0.8 + x.value * 0.2 }] }));
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(x.value, [0, 1], [`${c.accent}00`, c.accent]), borderColor: interpolateColor(x.value, [0, 1], [c.second, c.accent]) }));
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label} hitSlop={10} onPress={() => onChange(!on)}>
      <Animated.View style={[s.track, track]}><Animated.View style={[s.knob, knob]} /></Animated.View>
    </Pressable>
  );
}
/** The tick grows out of the ring's middle. */
export function Radio({ on }: { on: boolean }) {
  const c = useColors();
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.value = withTiming(on ? 1 : 0, { duration: 200, easing: Easing.out(Easing.cubic) }); }, [on, x]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - x.value }));
  const tick = useAnimatedStyle(() => ({ opacity: x.value, transform: [{ scale: 0.25 + x.value * 0.75 }] }));
  return (
    <View style={s.pick}>
      <Animated.View style={[s.radio, { borderColor: c.second }, ring]} />
      <Animated.View style={[s.tick, tick]}><Icon name="check-circle" weight={2} color={c.accent} /></Animated.View>
    </View>
  );
}
/** One of a few, side by side. What marks the choice slides to it. */
export function Segments<K extends string>({ all, on, pick, label }: { all: [K, string, IconName][]; on: K; pick: (k: K) => void; label: string }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const at = Math.max(0, all.findIndex(([k]) => k === on));
  const x = useSharedValue(at);
  useEffect(() => { x.value = withTiming(at, { duration: 220, easing: Easing.bezier(0.2, 0, 0, 1) }); }, [at, x]);
  const each = w / all.length;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * each }] }));
  return (
    <View style={[s.segments, { backgroundColor: c.quiet }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <View style={s.cells} onLayout={e => setW(e.nativeEvent.layout.width)}>
        <Animated.View style={[s.thumb, { width: each, backgroundColor: c.dark ? '#FFFFFF2B' : '#FFFFFF' }, slide]} />
        {all.map(([k, name, icon]) => (
          <Press key={k} role="radio" on={k === on} label={name} onPress={() => pick(k)} style={s.segment}>
            <Icon name={icon} size={22} weight={k === on ? 2 : 0} color={k === on ? c.accent : c.second} />
            <T size="second" weight="semi" color={k === on ? 'text' : 'second'} center>{name}</T>
          </Press>
        ))}
      </View>
    </View>
  );
}

export function Spin({ color, size = 20 }: { color?: string; size?: number }) {
  const c = useColors();
  const still = useReducedMotion();
  const a = useSharedValue(0);
  useEffect(() => { if (!still) a.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1); }, [a, still]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${a.value}deg` }] }));
  const k = color ?? c.second;
  return <Animated.View accessible={false} style={[{ width: size, height: size, borderRadius: size, borderWidth: 2.5, borderColor: k, borderTopColor: 'transparent' }, turn]} />;
}
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const c = useColors();
  const part = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }} style={[s.bar, { backgroundColor: c.quiet }]}>
      <View style={{ height: 4, borderRadius: 2, width: `${part * 100}%`, backgroundColor: c.accent }} />
    </View>
  );
}

/**
 * A sheet from the bottom over whatever is there. Dragging it down closes it, the page under it is out of reach
 * for a screen reader, and it scrolls when large text needs the room.
 */
export function SheetView({ children, onClose, onSettled, scroll = true, plain = true, label }: {
  children: ReactNode; onClose?: () => void; onSettled?: () => void; scroll?: boolean; plain?: boolean; label: string;
}) {
  const inside = <SheetBody onClose={onClose} onSettled={onSettled} scroll={scroll} label={label}>{children}</SheetBody>;
  return plain ? <Plain>{inside}</Plain> : inside;
}
function SheetBody({ children, onClose, onSettled, scroll, label }: { children: ReactNode; onClose?: () => void; onSettled?: () => void; scroll: boolean; label: string }) {
  const c = useColors();
  const { height, width, margin } = useRoom();
  const inset = useSafeAreaInsets();
  const still = useReducedMotion();
  const y = useSharedValue(still ? 0 : 500);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const done = useCallback(() => settled.current?.(), []);
  useEffect(() => {
    y.value = withTiming(0, { duration: still ? 0 : 240, easing: Easing.out(Easing.cubic) }, () => { runOnJS(done)(); });
  }, [y, still, done]);
  const close = () => onClose?.();
  const pan = Gesture.Pan().activeOffsetY(8).enabled(!!onClose)
    .onUpdate(e => { y.value = Math.max(0, e.translationY); })
    .onEnd(e => {
      if (e.translationY > 90 || e.velocityY > 900) runOnJS(close)();
      else y.value = withTiming(0, { duration: 160 });
    });
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const pad = { paddingHorizontal: margin + 4, paddingBottom: Math.max(16, inset.bottom + 8) };
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Appear ms={180} style={[StyleSheet.absoluteFill, s.shade]}>
        <Pressable style={s.fill} onPress={close} accessibilityLabel="Close" importantForAccessibility={onClose ? 'yes' : 'no'} />
      </Appear>
      <Animated.View accessibilityLabel={label}
        style={[s.sheet, { backgroundColor: c.paper === null && c.dark ? c.raised : c.bg, maxHeight: height - inset.top - 24, maxWidth: 640, width: Math.min(width, 640) }, move]}>
        <GestureDetector gesture={pan}>
          <View style={s.grab}>{onClose && <View style={[s.handle, { backgroundColor: c.second }]} />}</View>
        </GestureDetector>
        {scroll ? <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={pad}>{children}</ScrollView> : <View style={[pad, s.shrink]}>{children}</View>}
      </Animated.View>
    </View>
  );
}
/** A sheet that asks one thing before something is lost. */
export function Confirm({ title, more, yes, onYes, onNo, no = 'Cancel', bad = true, children }: {
  title: string; more?: string; yes: string; onYes: () => void; onNo: () => void; no?: string; bad?: boolean; children?: ReactNode;
}) {
  return (
    <SheetView onClose={onNo} label={title}>
      <T size="question" weight="bold" accessibilityRole="header">{title}</T>
      {!!more && <T color="second" style={s.gap8}>{more}</T>}
      {children}
      <View style={s.two}>
        <Button kind="quiet" onPress={onNo} style={s.half}>{no}</Button>
        <Button kind={bad ? 'bad' : 'main'} onPress={onYes} style={s.half}>{yes}</Button>
      </View>
    </SheetView>
  );
}

export const s = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, under: { textDecorationLine: 'underline' },
  gap2: { marginTop: 2 }, gap4: { marginTop: 4 }, gap8: { marginTop: 8 }, gap12: { marginTop: 12 }, gap16: { marginTop: 16 }, gap24: { marginTop: 24 },
  button: { minHeight: 52, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  do: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 10, right: 10, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  hair: { height: StyleSheet.hairlineWidth * 2, alignSelf: 'stretch' },
  row: { minHeight: 60, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 14 },
  wash: { marginHorizontal: -12, paddingHorizontal: 12, borderRadius: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20 },
  value: { flexShrink: 1, maxWidth: '55%', textAlign: 'right' },
  track: { width: 52, height: 32, borderRadius: 16, borderWidth: 2, padding: 4, justifyContent: 'center' }, knob: { width: 20, height: 20, borderRadius: 10 },
  pick: { width: 24, height: 24 }, radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 2, margin: 1.5 }, tick: { position: 'absolute' },
  segments: { borderRadius: 14, padding: 4 }, cells: { flexDirection: 'row' }, thumb: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 10 },
  segment: { flex: 1, minHeight: 64, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { height: 4, borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  shade: { backgroundColor: '#00000080' },
  sheet: { position: 'absolute', bottom: 0, alignSelf: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  grab: { height: 28, alignItems: 'center', justifyContent: 'center' }, handle: { width: 36, height: 4, borderRadius: 2, opacity: 0.5 },
  two: { flexDirection: 'row', gap: 12, marginTop: 24, marginBottom: 8 }, half: { flex: 1 },
});
