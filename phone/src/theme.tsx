/** The two looks in light and dark, the three papers, and the one text component. */
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { Text, useColorScheme, useWindowDimensions } from 'react-native';
import type { TextProps, TextStyle } from 'react-native';
import { useApp } from './store';
import type { Page } from './store';

export type Colors = {
  bg: string; raised: string; text: string; second: string; accent: string; talk: string; onTalk: string; good: string; warn: string;
  bad: string; hair: string; code: string; mark: string; quiet: string; ring: string; dark: boolean; paper: Page | null;
};
const base = (o: Partial<Colors>, light: boolean): Colors => ({
  hair: light ? '#14202B24' : '#FFFFFF24', code: light ? '#14202B0F' : '#FFFFFF14', mark: light ? '#FFC25A73' : '#FFC25A4D',
  quiet: light ? '#14202B14' : '#FFFFFF1C', ring: 'transparent', dark: !light, paper: null, ...o,
} as Colors);

export const COLORS: Record<'companion' | 'simple', Record<'light' | 'dark', Colors>> = {
  companion: {
    light: base({ bg: '#DCE9F2', raised: '#FFFFFF', text: '#14202B', second: '#40525F', accent: '#B23314', talk: '#C83A1A', onTalk: '#FFFFFF',
      good: '#17653B', warn: '#7A4300', bad: '#A62424' }, true),
    dark: base({ bg: '#061A26', raised: '#0F2636', text: '#FFF0D5', second: '#B9C6CF', accent: '#FF9A73', talk: '#C83A1A', onTalk: '#FFFFFF',
      good: '#B9E361', warn: '#FFCF85', bad: '#FFA79C' }, false),
  },
  simple: {
    light: base({ bg: '#FFFFFF', raised: '#F2F5F9', text: '#10151D', second: '#55606E', accent: '#1746D1', talk: '#1746D1', onTalk: '#FFFFFF',
      good: '#17653B', warn: '#7A4300', bad: '#A62424', mark: '#1746D126' }, true),
    dark: base({ bg: '#0D1218', raised: '#161D26', text: '#F1F4F8', second: '#AEB9C6', accent: '#8FB0FF', talk: '#8FB0FF', onTalk: '#0D1218',
      good: '#97DFAC', warn: '#FFCF85', bad: '#FFA79C', mark: '#8FB0FF40' }, false),
  },
};
/** Paper is the same by day and by night. On coral and blue, red and orange can't be read, so ink does that work. */
const ink = '#18151B';
export const PAPER: Record<Page, Colors> = {
  now: base({ bg: '#F6E6D4', raised: '#FBF2E7', text: ink, second: '#51463C', accent: '#B23314', talk: '#C83A1A', onTalk: '#FFFFFF', good: '#17653B',
    warn: '#7A4300', bad: '#A62424', hair: '#18151B2E', code: '#E9D5BE', quiet: '#E3CDB4', paper: 'now' }, true),
  conversation: base({ bg: '#8AA6E9', raised: '#9DB5EE', text: ink, second: '#2C3454', accent: ink, talk: '#C83A1A', onTalk: '#FFFFFF', good: ink,
    warn: ink, bad: ink, hair: '#18151B40', code: '#6F8FDC', quiet: '#7896DF', mark: '#FFF3C770', ring: ink, paper: 'conversation' }, true),
  inbox: base({ bg: '#E96E5C', raised: '#F08A79', text: ink, second: '#3A1E1A', accent: ink, talk: '#C83A1A', onTalk: '#FFFFFF', good: ink,
    warn: ink, bad: ink, hair: '#18151B40', code: '#DB5F4D', quiet: '#D9604E', ring: ink, paper: 'inbox' }, true),
};

const Paint = createContext<Colors>(COLORS.companion.dark);
export const useColors = () => useContext(Paint);
export const Paper = ({ of, children }: { of: Page; children: ReactNode }) => <Paint.Provider value={PAPER[of]}>{children}</Paint.Provider>;
export const Painted = ({ with: c, children }: { with: Colors; children: ReactNode }) => <Paint.Provider value={c}>{children}</Paint.Provider>;
export function useDark(): boolean {
  const system = useColorScheme();
  const pick = useApp(s => s.appearance);
  return pick === 'system' ? system !== 'light' : pick === 'dark';
}
export const useLook = () => COLORS[useApp(s => s.look)][useDark() ? 'dark' : 'light'];
/** The colours under everything, whatever paper this is on: sheets and settings take these. */
export function Plain({ children }: { children: ReactNode }) {
  return <Paint.Provider value={useLook()}>{children}</Paint.Provider>;
}

export const SIZE = {
  folder: [28, 34], title: [24, 30], request: [22, 29], live: [22, 31], question: [20, 27], reply: [17, 25], row: [17, 23], button: [16, 21],
  second: [14, 20], small: [13, 18],
} as const;
const FACE = { regular: 'Figtree_400Regular', medium: 'Figtree_500Medium', semi: 'Figtree_600SemiBold', bold: 'Figtree_700Bold' } as const;
export const face = (w: keyof typeof FACE): TextStyle => ({ fontFamily: FACE[w] });

type Ink = 'text' | 'second' | 'accent' | 'good' | 'warn' | 'bad' | 'onTalk';
export type TProps = TextProps & { size?: keyof typeof SIZE; weight?: keyof typeof FACE; color?: Ink; tint?: string; center?: boolean; numbers?: boolean };
export function T({ size = 'reply', weight = 'regular', color = 'text', tint, center, numbers, style, ...rest }: TProps) {
  const c = useColors();
  const [fontSize, lineHeight] = SIZE[size];
  return <Text {...rest} style={[FACES[weight], { fontSize, lineHeight, color: tint ?? c[color] }, center && CENTER, numbers && NUMBERS, style]} />;
}
const FACES = { regular: face('regular'), medium: face('medium'), semi: face('semi'), bold: face('bold') };
const CENTER: TextStyle = { textAlign: 'center' };
const NUMBERS: TextStyle = { fontVariant: ['tabular-nums'] };

/** What the window allows: margins, whether text is large, and whether there is room for two panes. */
export function useRoom() {
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width >= 600 && width > height * 0.85;
  return {
    width, height, fontScale, margin: width < 360 ? 16 : 20, large: fontScale >= 1.3, huge: fontScale >= 1.75, wide,
    foldable: wide && height >= 480,
  };
}
