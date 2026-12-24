import Svg, { Path } from 'react-native-svg';
import { ICONS } from './icons.data';
import { useColors } from './theme';

export type IconName = keyof typeof ICONS;
/** Phosphor icons. Always beside words or under a label, so a screen reader skips the picture. */
export function Icon({ name, size = 24, color, weight = 0 }: { name: IconName; size?: number; color?: string; weight?: 0 | 1 | 2 }) {
  const c = useColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" accessible={false} importantForAccessibility="no">
      <Path d={ICONS[name][weight]} fill={color ?? c.text} />
    </Svg>
  );
}
