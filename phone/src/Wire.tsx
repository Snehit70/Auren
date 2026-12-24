import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedProps, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Icon } from './icons';
import { useColors } from './theme';

const Dash = Animated.createAnimatedComponent(Path);
/** The phone at one end and the PC at the other. The line grows as far as pairing got, and breaks where it stopped. */
export function Wire({ part, broken, moving }: { part: number; broken: boolean; moving: boolean }) {
  const c = useColors();
  const still = useReducedMotion();
  const x = useSharedValue(0);
  const flow = useSharedValue(0);
  useEffect(() => { x.value = still ? part : withTiming(part, { duration: 500, easing: Easing.out(Easing.cubic) }); }, [part, still, x]);
  useEffect(() => {
    if (moving && !still) flow.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
    return () => { cancelAnimation(flow); flow.value = 0; };
  }, [moving, still, flow]);
  const grown = useAnimatedProps(() => ({ d: `M4 20H${4 + 192 * x.value}`, opacity: 1 - flow.value * 0.35 }));
  const end = 4 + 192 * part;
  return (
    <View style={at.wire} accessible={false} importantForAccessibility="no-hide-descendants">
      <Icon name="device-mobile" size={44} />
      <Svg style={at.fill} height={40} viewBox="0 0 200 40" preserveAspectRatio="none">
        <Path d="M4 20H196" stroke={c.hair} strokeWidth={4} strokeLinecap="round" />
        <Dash animatedProps={grown} stroke={broken ? c.bad : c.accent} strokeWidth={4} strokeLinecap="round" />
        {broken && <Path d={`M${end - 4} 10L${end + 6} 30`} stroke={c.bad} strokeWidth={4} strokeLinecap="round" />}
      </Svg>
      <Icon name="desktop-tower" size={44} color={part === 1 && !broken ? c.text : c.second} />
    </View>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 },
  wire: { flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 36, maxWidth: 420, alignSelf: 'center', width: '100%' },
});
