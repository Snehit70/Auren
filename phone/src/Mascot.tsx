/** The mascot picked on the PC, in still poses that breathe a little. There is one on screen at a time. */
import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useApp } from './store';
import type { Mood } from './words';

type Pose = 'ask' | 'idle' | 'listen' | 'sleep' | 'speak' | 'think' | 'type';
/** Width and height of the art, and where the feet are across it. */
type Art = [ImageSourcePropType, number, number, number];
/** `tall` is how much of the art's own height an idle figure takes, so all three stand equally tall. */
const CAST: Record<string, { tall: number; drop: number; poses: Record<Pose, Art> }> = {
  neri: { tall: 510, drop: 0, poses: {
    ask: [require('../assets/art/neri-ask.webp'), 444, 614, 0.5], idle: [require('../assets/art/neri-idle.webp'), 410, 510, 0.48],
    listen: [require('../assets/art/neri-listen.webp'), 530, 514, 0.35], sleep: [require('../assets/art/neri-sleep.webp'), 412, 424, 0.46],
    speak: [require('../assets/art/neri-speak.webp'), 422, 514, 0.5], think: [require('../assets/art/neri-think.webp'), 456, 510, 0.53],
    type: [require('../assets/art/neri-type.webp'), 400, 534, 0.5],
  } },
  auren: { tall: 330, drop: 22, poses: {
    ask: [require('../assets/art/auren-ask.webp'), 440, 460, 0.5], idle: [require('../assets/art/auren-idle.webp'), 440, 460, 0.5],
    listen: [require('../assets/art/auren-listen.webp'), 440, 460, 0.5], sleep: [require('../assets/art/auren-sleep.webp'), 440, 460, 0.5],
    speak: [require('../assets/art/auren-speak.webp'), 440, 460, 0.5], think: [require('../assets/art/auren-think.webp'), 440, 460, 0.5],
    type: [require('../assets/art/auren-type.webp'), 440, 460, 0.5],
  } },
  veyra: { tall: 290, drop: 14, poses: {
    ask: [require('../assets/art/veyra-ask.webp'), 440, 460, 0.47], idle: [require('../assets/art/veyra-idle.webp'), 440, 460, 0.47],
    listen: [require('../assets/art/veyra-listen.webp'), 440, 460, 0.47], sleep: [require('../assets/art/veyra-sleep.webp'), 440, 460, 0.47],
    speak: [require('../assets/art/veyra-speak.webp'), 440, 460, 0.47], think: [require('../assets/art/veyra-think.webp'), 440, 460, 0.47],
    type: [require('../assets/art/veyra-type.webp'), 440, 460, 0.47],
  } },
};
export const MASCOTS = Object.keys(CAST);
export const mascotName = (id: string) => id && id[0].toUpperCase() + id.slice(1);
/** The PC's own choice when it says one this app has drawn, otherwise the one kept on this phone. */
export function useMascot(): string {
  const theirs = useApp(s => s.pc.mascot);
  const mine = useApp(s => s.mascot);
  return CAST[theirs] ? theirs : CAST[mine] ? mine : 'neri';
}

const POSE: Record<Mood, Pose> = {
  off: 'sleep', waking: 'idle', idle: 'idle', listening: 'listen', thinking: 'think', working: 'type', speaking: 'speak', aloud: 'speak',
  asking: 'ask', done: 'speak', error: 'think', away: 'type',
};

/** Stands on the bottom of a box as tall as it is, with its feet in the middle. `asleep` after a quiet while. */
export function Mascot({ mood, height, asleep, who }: { mood: Mood; height: number; asleep?: boolean; who?: string }) {
  const picked = useMascot();
  const still = useReducedMotion();
  const calm = useApp(s => s.still || s.system.saver) || still;
  const cast = CAST[who ?? picked];
  const pose = asleep && mood === 'idle' ? 'sleep' : POSE[mood];
  const [src, w, h, foot] = cast.poses[pose];
  const k = height / cast.tall;
  const slow = pose === 'sleep' ? 2600 : pose === 'type' ? 420 : 1700;
  const y = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(y);
    y.value = 0;
    if (!calm) y.value = withRepeat(withTiming(1, { duration: slow, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(y);
  }, [calm, slow, y]);
  const breathe = useAnimatedStyle(() => ({ transform: [{ translateY: -y.value * height * 0.018 }, { scaleY: 1 + y.value * 0.012 }] }));
  return (
    <View style={{ width: height * 0.84, height }} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View key={(who ?? picked) + pose} entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)}
        style={[at.pose, { width: w * k, height: h * k, bottom: -cast.drop * k, left: height * 0.42 - foot * w * k }]}>
        <Animated.View style={[StyleSheet.absoluteFill, breathe]}><Image source={src} fadeDuration={0} style={{ width: w * k, height: h * k }} /></Animated.View>
      </Animated.View>
    </View>
  );
}
const at = StyleSheet.create({ pose: { position: 'absolute' } });
