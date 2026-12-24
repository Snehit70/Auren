/** The app itself, small: for choosing a look. Drawn with the same desk, papers and colours, so it can't go stale. */
import { StyleSheet, Text, View } from 'react-native';
import { Desk } from './Desk';
import { Folder } from './Folder';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Mascot } from './Mascot';
import type { Look } from './store';
import { COLORS, face, PAPER, useDark } from './theme';
import type { Colors } from './theme';

const HIGH = 1.9;
export function Mini({ look, width }: { look: Look; width: number }) {
  const dark = useDark();
  const c = COLORS[look][dark ? 'dark' : 'light'];
  const u = width / 508;
  const small = (size: number, color: string, weight: 'regular' | 'bold' | 'semi' = 'regular') => [face(weight), { fontSize: size * u, lineHeight: size * 1.3 * u, color }];
  const box = { width, height: width * HIGH, backgroundColor: c.bg };
  if (look === 'simple') return (
    <View style={[box, { padding: 30 * u }]} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <View style={[at.line, { gap: 12 * u, height: 60 * u }]}><Text allowFontScaling={false} style={[...small(38, c.text, 'bold'), at.fill]}>auren</Text><View style={{ width: 16 * u, height: 16 * u, borderRadius: 8 * u, backgroundColor: c.good }} /><Text allowFontScaling={false} style={small(28, c.text, 'semi')}>Studio PC</Text><Icon name="gear-six" size={38 * u} color={c.text} /></View>
      <View style={[at.line, { gap: 34 * u, height: 70 * u, borderBottomWidth: 1, borderBottomColor: c.hair }]}>
        <View><Text allowFontScaling={false} style={small(29, c.text, 'bold')}>Now</Text><View style={{ height: 7 * u, backgroundColor: c.accent, marginTop: 4 * u }} /></View>
        <Text allowFontScaling={false} style={small(29, c.second)}>Conversation</Text><Text allowFontScaling={false} style={small(29, c.second)}>Inbox</Text>
      </View>
      <View style={[at.line, { gap: 16 * u, marginTop: 34 * u }]}><Mascot mood="idle" height={96 * u} /><Text allowFontScaling={false} style={small(34, c.text, 'bold')}>Ready</Text></View>
      <Text allowFontScaling={false} style={[...small(29, c.second), { marginTop: 30 * u }]}>Try one:</Text>
      {["What's on my screen?", 'Pause the music'].map(t => <View key={t} style={{ paddingVertical: 20 * u, borderBottomWidth: 1, borderBottomColor: c.hair }}><Text allowFontScaling={false} style={small(29, c.text)}>{t}</Text></View>)}
      <Foot c={c} u={u} />
    </View>
  );
  const folder = (of: 'inbox' | 'conversation' | 'now', top: number, icon: IconName, title: string) => (
    <View style={{ position: 'absolute', top: top * u, width, height: width * HIGH - top * u }}>
      <Folder of={of} width={width} height={width * HIGH - top * u} />
      <View style={[at.line, { gap: 18 * u, paddingLeft: 42 * u, height: 90 * u }]}><Icon name={icon} weight={1} size={44 * u} color={PAPER.now.text} /><Text allowFontScaling={false} style={small(35, PAPER.now.text, 'bold')}>{title}</Text></View>
    </View>
  );
  return (
    <View style={[box, at.clip]} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Desk width={width} dark={dark} mood="idle" run={false} />
      {folder('inbox', 520, 'tray', 'Inbox')}{folder('conversation', 604, 'chats-circle', 'Conversation')}{folder('now', 688, 'asterisk', 'Now')}
      <Foot c={PAPER.now} u={u} />
    </View>
  );
}
function Foot({ c, u }: { c: Colors; u: number }) {
  return (
    <View style={[at.line, at.foot, { left: 36 * u, right: 36 * u, bottom: 34 * u, gap: 26 * u }]}>
      <View style={[at.fill, { borderBottomWidth: 1.5, borderBottomColor: c.second, height: 50 * u }]} />
      <View style={[at.mid, { width: 78 * u, height: 78 * u, borderRadius: 39 * u, backgroundColor: c.talk }]}><Icon name="microphone" weight={2} size={40 * u} color={c.onTalk} /></View>
      <Icon name="headphones" size={42 * u} color={c.text} />
    </View>
  );
}
const at = StyleSheet.create({ line: { flexDirection: 'row', alignItems: 'center' }, fill: { flex: 1 }, mid: { alignItems: 'center', justifyContent: 'center' }, clip: { overflow: 'hidden' }, foot: { position: 'absolute' } });
