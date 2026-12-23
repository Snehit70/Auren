import { Image, View } from 'react-native';

// Show only the desk or the mountain prints from the approved design board.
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
  const size = Math.max(width, height * 504 / 446);
  return <View style={{width, height, alignItems: 'center', justifyContent: 'flex-start', overflow: 'hidden'}}>
    <View style={{marginTop: Math.min(0, (height - size * 446 / 504) * .65)}}>
      <Detail x={4} y={100} w={504} h={446} width={size}/>
    </View>
  </View>;
}
export function Picture({width}: {width: number}) {
  return <Detail x={542} y={529} w={172} h={146} width={width}/>;
}
