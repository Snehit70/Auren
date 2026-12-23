import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { ComponentProps, ReactNode } from 'react';
import { useDesk } from './store';

export const ink = '#191815';
export const cream = '#fff0d5';
export const paper = { now: '#f9e8d1', inbox: '#fd937d', chat: '#aebff1' };
export const red = '#c83719';
type Symbol = ComponentProps<typeof Feather>['name'];
export function Icon({ name, size = 22, color = ink }: {name: Symbol; size?: number; color?: string}) {
  return <Feather name={name} size={size} color={color}/>;
}
export function tap() {
  if (useDesk.getState().haptics) void Haptics.selectionAsync().catch(() => {});
}
export function Button({ label, onPress, children, style, disabled = false }: {
  label: string; onPress: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    onPress={() => { tap(); onPress(); }}
    style={({ pressed }) => [ui.touch, style, { opacity: disabled ? .48 : pressed ? .55 : 1 }]}>
    {children}
  </Pressable>;
}
export function Track() {
  const { playing, play, online } = useDesk();
  return <View style={[ui.row, { paddingVertical: 8 }]}>
    <View style={ui.record}><View style={ui.center}/></View>
    <View style={{flex: 1}}><Text style={ui.title}>Space Song</Text><Text style={ui.body}>Beach House</Text></View>
    <Button label={playing ? 'Pause music' : 'Play music'} disabled={!online} onPress={play} style={ui.round}>
      <Icon name={playing ? 'pause' : 'play'} size={19}/>
    </Button>
  </View>;
}
export const ui = StyleSheet.create({
  touch: { minHeight: 46, minWidth: 46, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 18, fontWeight: '800', color: ink, letterSpacing: -.5 },
  body: { fontSize: 17, color: ink, lineHeight: 24 },
  small: { fontSize: 14, fontWeight: '600', color: '#443e38' },
  rule: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#433b35' },
  round: { borderRadius: 30, backgroundColor: cream },
  record: { backgroundColor: '#191c32', width: 56, height: 56, borderRadius: 28, borderColor: '#34354a', borderWidth: 7, alignItems: 'center', justifyContent: 'center' },
  center: { width: 18, height: 18, borderRadius: 10, borderWidth: 7, borderColor: '#fd907d', backgroundColor: cream },
});
