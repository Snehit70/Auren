/**
 * How things come and go. Reanimated's own `entering`, `exiting` and `layout` are not used anywhere in the app:
 * with this React Native they lose track of views that are swapped quickly, and Android closes the app
 * (software-mansion/react-native-reanimated#7493).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

type Look = { style?: StyleProp<ViewStyle>; children: ReactNode };
/** Milliseconds to come in and to go, and to wait before each. `from` is how far below its place it starts. */
type How = { ms?: number; delay?: number; from?: number; away?: number; hold?: number; touch?: 'auto' | 'box-none' };

/** Fades in as it appears. */
export const Appear = (p: Look & How) => <Layer {...p} n={0} on />;

/** Shows what `id` names, or nothing when it is empty. When that changes, what was there fades away under what comes. */
export function Swap({ id, style, children, ...how }: Look & How & { id: string }) {
  const [now, setNow] = useState({ id, n: 0 });
  const [old, setOld] = useState<(Look & { n: number })[]>([]);
  const last = useRef<Look>({ style, children });
  if (now.id !== id) {
    if (now.id) setOld([...old, { n: now.n, ...last.current }]);
    setNow({ id, n: now.n + 1 });
  }
  useEffect(() => { last.current = { style, children }; });
  const gone = useCallback((n: number) => setOld(all => all.filter(o => o.n !== n)), []);
  return (
    <>
      {[...old, ...(id ? [{ n: now.n, style, children }] : [])].map(o => <Layer key={o.n} {...how} {...o} on={!!id && o.n === now.n} gone={gone} />)}
    </>
  );
}

function Layer({ n, on, gone, style, children, ms = 140, delay = 0, from = 0, away = 140, hold = 0, touch = 'auto' }: Look & How & { n: number; on: boolean; gone?: (n: number) => void }) {
  const o = useSharedValue(ms ? 0 : 1);
  const y = useSharedValue(from);
  useEffect(() => {
    if (on) {
      o.value = withDelay(delay, withTiming(1, { duration: ms }));
      y.value = withDelay(delay, withTiming(0, { duration: ms }));
      return;
    }
    o.value = withDelay(hold, withTiming(0, { duration: away }));
    const t = setTimeout(() => gone?.(n), hold + away + 20);
    return () => clearTimeout(t);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = useAnimatedStyle(() => (from ? { opacity: o.value, transform: [{ translateY: y.value }] } : { opacity: o.value }));
  return (
    <Animated.View pointerEvents={on ? touch : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[style, move]}>{children}</Animated.View>
  );
}
