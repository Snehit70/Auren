/**
 * The pages opened over the app. Each slides in over the last, which moves aside a little and dims, and the way back
 * is the same in reverse. A page under another stays as it was, so going back finds it where it was scrolled to.
 * Like everything in fade.tsx, it takes pages away itself: Reanimated's own `exiting` can close the app.
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useLook } from './theme';

const IN = { duration: 340, easing: Easing.bezier(0.2, 0, 0, 1) };
const OUT = { duration: 260, easing: Easing.bezier(0.2, 0, 0, 1) };

/** `on` is in the route, `off` slides away, and `under` was replaced and waits until what replaced it covers it. */
type Leaf = { id: number; name: string; how: 'on' | 'off' | 'under' };
type All = { route: string[]; leaves: Leaf[]; n: number };

function turn({ leaves, n }: All, route: string[]): All {
  const on = leaves.filter(l => l.how === 'on');
  let same = 0;
  while (same < on.length && same < route.length && on[same].name === route[same]) same++;
  const more = route.slice(same).map((name, i): Leaf => ({ id: n + i, name, how: 'on' }));
  const gone = on.slice(same);
  const going = more.length ? gone.map((l): Leaf => ({ ...l, how: 'under' })) : gone.slice(-1).map((l): Leaf => ({ ...l, how: 'off' }));
  return { route, n: n + more.length, leaves: [...on.slice(0, same), ...going, ...leaves.filter(l => l.how !== 'on'), ...more] };
}

export function Stack({ route, children }: { route: string[]; children: (name: string) => ReactNode }) {
  const [all, setAll] = useState<All>(() => turn({ route: [], leaves: [], n: 0 }, route));
  if (all.route !== route) setAll(turn(all, route));
  const drop = useCallback((id: number) => setAll(a => ({ ...a, leaves: a.leaves.filter(l => l.id !== id) })), []);
  const top = all.leaves.map(l => l.how).lastIndexOf('on');
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Shade on={top >= 0} block />
      {all.leaves.map((l, i) => <Page key={l.id} id={l.id} how={l.how} covered={i < top} drop={drop}>{children(l.name)}</Page>)}
    </View>
  );
}

function Page({ id, how, covered, drop, children }: { id: number; how: Leaf['how']; covered: boolean; drop: (id: number) => void; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const c = useLook();
  const x = useSharedValue(1);
  const aside = useSharedValue(0);
  useEffect(() => {
    if (how === 'on') { x.value = withTiming(0, IN); return; }
    if (how === 'off') x.value = withTiming(1, OUT);
    const t = setTimeout(() => drop(id), (how === 'off' ? OUT : IN).duration + 40);
    return () => clearTimeout(t);
  }, [how, id, drop, x]);
  useEffect(() => { aside.value = withTiming(covered ? 1 : 0, covered ? IN : OUT); }, [covered, aside]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: (x.value - aside.value * 0.24) * width }] }));
  const live = how === 'on' && !covered;
  return (
    <Animated.View pointerEvents={live ? 'auto' : 'none'} importantForAccessibility={live ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, move]}>
      {children}
      <Shade on={covered} />
    </Animated.View>
  );
}

/** Dims what is behind. With `block`, a second tap while a page is still sliding in doesn't reach what is under it. */
function Shade({ on, block }: { on: boolean; block?: boolean }) {
  const o = useSharedValue(0);
  useEffect(() => { o.value = withTiming(on ? 0.4 : 0, on ? IN : OUT); }, [on, o]);
  const dim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents={on && block ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, dim]} />;
}
