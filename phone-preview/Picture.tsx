import { Image, View } from 'react-native';

import { useEffect } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useDesk } from './store';

// The sample inbox uses the mountain prints from the concept image.
// The controls, text and draggable sheets are all native views.
const board = require('./assets/concept.png');
function Detail({x, y, w, h, width}: {x: number; y: number; w: number; h: number; width: number}) {
  const scale = width / w;
  return <View style={{width, height: h * scale, overflow: 'hidden'}}>
    <Image source={board} fadeDuration={0} resizeMode="stretch" style={{
      position: 'absolute', left: -x * scale, top: -y * scale,
      width: 1536 * scale, height: 1024 * scale,
    }}/>
  </View>;
}

export function Scene({ width, height }: {width: number; height: number}) {
  const online = useDesk(s => s.online);
  const playing = useDesk(s => s.playing);
  const motion = useSharedValue(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (online && !reduce) {
      motion.value = withRepeat(withTiming(1, {duration: playing ? 680 : 1700,
        easing: Easing.inOut(Easing.sin)}), -1, true);
    } else motion.value = 0;
    return () => cancelAnimation(motion);
  }, [motion, online, playing, reduce]);
  const hover = useAnimatedStyle(() => ({
    transform: [{translateY: -6 * motion.value}, {rotate: (playing ? 10 * motion.value - 5 : 0) + 'deg'}],
  }));
  const size = Math.max(width, height);
  const top = Math.max(-size * .25, (height - size) * .58);
  return <View style={{width, height, overflow: 'hidden'}}>
    <Image source={require('./assets/desk.png')} fadeDuration={0}
      style={{position: 'absolute', width: size, height: size, top, left: (width - size) / 2}}/>
    <Animated.Image source={require('./assets/neri.png')} fadeDuration={0}
      style={[{position: 'absolute', width: size * .225, height: size * .225,
        left: width / 2 - size * .06, top: Math.min(top + size * .32, height - size * .225 - 26)}, hover]}/>
  </View>;
}
export function Picture({width}: {width: number}) {
  return <Detail x={542} y={529} w={172} h={146} width={width}/>;
}
