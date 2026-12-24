/** The voice line: what the microphone hears, newest at the right. Drawn on the UI thread from the real level. */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { level } from './store';
import { useColors } from './theme';

const Wave = Animated.createAnimatedComponent(Path);
const N = 56;
export function Level({ on, height = 44, color }: { on: boolean; height?: number; color?: string }) {
  const c = useColors();
  const seen = useSharedValue<number[]>(new Array(N).fill(0));
  const last = useSharedValue(0);
  const frame = useFrameCallback(f => {
    if (f.timeSinceFirstFrame - last.value < 45) return;
    last.value = f.timeSinceFirstFrame;
    seen.value = [...seen.value.slice(1), level.value];
  }, false);
  useEffect(() => {
    last.value = 0;
    frame.setActive(on);
    if (!on) seen.value = new Array(N).fill(0);
    return () => frame.setActive(false);
  }, [on, frame, last, seen]);
  const props = useAnimatedProps(() => {
    let d = '';
    for (let i = 0; i < N; i++) {
      const x = 3 + i * 6;
      const r = 1 + seen.value[i] * 19;
      d += `M${x} ${(22 - r).toFixed(1)}V${(22 + r).toFixed(1)}`;
    }
    return { d };
  });
  return (
    <View style={{ height, alignSelf: 'stretch' }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={height} viewBox={`0 0 ${N * 6} 44`} preserveAspectRatio="none">
        <Wave animatedProps={props} stroke={color ?? c.accent} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}
