/** A paper folder: a tab at the top left, real paper all the way down. Drawn once and only ever moved. */
import { memo } from 'react';
import { Image as Picture, View } from 'react-native';
import Svg, { ClipPath, Defs, Image, Path } from 'react-native-svg';
import type { Page } from './store';
import { PAPER } from './theme';

const TEXTURE = { now: require('../assets/art/paper-cream.webp'), conversation: require('../assets/art/paper-blue.webp'), inbox: require('../assets/art/paper-coral.webp') };
/** Where the tab ends, on a folder 508 wide. */
const TAB: Record<Page, number> = { inbox: 312, conversation: 318, now: 300 };
const DROP = 40;
const HEAD = 90;
const PAD = 10;
const path = (t: number, h: number) => `M0 ${h}V38Q0 0 38 0H${t}C${t + 32} 0 ${t + 34} ${DROP} ${t + 70} ${DROP}H470Q508 ${DROP} 508 ${DROP + 38}V${h}`;

export const Folder = memo(function Folder({ of, width, height }: { of: Page; width: number; height: number }) {
  const k = width / 508;
  const head = HEAD * k;
  const paper = { width, height: width * 1536 / 762 };
  const d = path(TAB[of], HEAD);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width, height }}>
      <Svg width={width} height={(HEAD + PAD) * k} viewBox={`0 ${-PAD} 508 ${HEAD + PAD}`} style={{ position: 'absolute', top: -PAD * k }}>
        <Defs><ClipPath id={`f-${of}`}><Path d={`${d}Z`} /></ClipPath></Defs>
        <Path d={d} fill="none" stroke="#000000" strokeOpacity={0.07} strokeWidth={18} />
        <Path d={d} fill="none" stroke="#000000" strokeOpacity={0.12} strokeWidth={8} />
        <Path d={`${d}Z`} fill={PAPER[of].bg} />
        <Image href={TEXTURE[of]} width={508} height={1024} preserveAspectRatio="none" clipPath={`url(#f-${of})`} />
        <Path d={d} fill="none" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={2} />
      </Svg>
      <View style={{ position: 'absolute', top: head - 0.5, width, height: Math.max(0, height - head + 0.5), overflow: 'hidden', backgroundColor: PAPER[of].bg }}>
        <Picture source={TEXTURE[of]} fadeDuration={0} resizeMode="stretch" style={[paper, { marginTop: -head }]} />
      </View>
    </View>
  );
});
/** How far down the right side of a folder its paper starts. */
export const notch = (width: number) => DROP * width / 508;
