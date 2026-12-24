/** A reply: its markdown, the sentence being read aloud, and what can be done with it. */
import { memo, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { engine, tell } from './engine';
import { Icon } from './icons';
import { blocks, marked } from './markdown';
import type { Block, Run } from './markdown';
import { openSheet, push, say, usePick } from './store';
import { face, T, useColors } from './theme';
import { Do, IconButton, Press } from './ui';

type Mark = { from: number; to: number } | undefined;

function Words({ runs, mark, bold, size = 'reply' }: { runs: Run[]; mark: Mark; bold?: boolean; size?: 'reply' | 'question' | 'second' }) {
  const c = useColors();
  return (
    <T size={size} weight={bold ? 'bold' : 'regular'} selectable>
      {runs.map((r, i) => {
        const style = [r.bold && face('bold'), r.italic && at.italic, r.code && [at.mono, { backgroundColor: c.code }], !!r.link && { color: c.accent, textDecorationLine: 'underline' as const }];
        const parts = mark ? marked(r, mark.from, mark.to) : [{ text: r.text, on: false }];
        return (
          <Text key={i} style={style} onPress={r.link ? () => openSheet({ kind: 'open', url: r.link! }) : undefined} accessibilityRole={r.link ? 'link' : undefined}>
            {parts.map((p, n) => (p.on ? <Text key={n} style={{ backgroundColor: c.mark }}>{p.text}</Text> : p.text))}
          </Text>
        );
      })}
    </T>
  );
}
function Code({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={[at.code, { backgroundColor: c.code }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={at.fill} contentContainerStyle={at.codeIn}>
        <T selectable style={at.mono} size="second">{text}</T>
      </ScrollView>
      <IconButton name="copy" size={20} label="Copy the code" onPress={() => copy(text)} />
    </View>
  );
}
function Table({ rows, mark }: { rows: Run[][][]; mark: Mark }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View>
        {rows.map((row, y) => (
          <View key={y} style={[at.tr, { borderBottomColor: c.hair, borderBottomWidth: y === rows.length - 1 ? 0 : 1 }]}>
            {row.map((cell, x) => <View key={x} style={at.td}><Words size="second" runs={cell} mark={mark} bold={y === 0} /></View>)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
function Piece({ b, mark }: { b: Block; mark: Mark }): ReactNode {
  const c = useColors();
  switch (b.kind) {
    case 'head': return <View accessibilityRole="header" style={at.head}><Words runs={b.runs} mark={mark} bold size={b.level < 3 ? 'question' : 'reply'} /></View>;
    case 'item': return (
      <View style={[at.item, { paddingLeft: b.depth * 18 }]}>
        <T style={at.mark}>{b.mark}</T><View style={at.fill}><Words runs={b.runs} mark={mark} /></View>
      </View>
    );
    case 'quote': return <View style={[at.quote, { borderLeftColor: c.second }]}><Words runs={b.runs} mark={mark} /></View>;
    case 'code': return <Code text={b.text} />;
    case 'table': return <Table rows={b.rows} mark={mark} />;
    case 'rule': return <View style={{ height: 1, backgroundColor: c.hair, marginVertical: 6 }} />;
    default: return <Words runs={b.runs} mark={mark} />;
  }
}
/** About twenty lines. Longer ones in Conversation wait behind "Show all". */
const TALL = 520;
export const Reply = memo(function Reply({ id, text, whole }: { id: string; text: string; whole?: boolean }) {
  const parts = useMemo(() => blocks(text), [text]);
  const { reading } = usePick(s => ({ reading: s.voice.reading?.id === id ? s.voice.reading : undefined }));
  const [all, setAll] = useState(false);
  const [high, setHigh] = useState(0);
  const cut = !whole && !all && high > TALL + 80;
  return (
    <View>
      <View style={cut ? at.cut : undefined}>
        <View style={at.reply} onLayout={e => setHigh(e.nativeEvent.layout.height)}>
          {parts.map((b, i) => <Piece key={i} b={b} mark={reading} />)}
        </View>
      </View>
      {cut && <Do icon="caret-down" onPress={() => setAll(true)}>Show all</Do>}
    </View>
  );
});

function copy(text: string) {
  tell(engine().copy(text, false));
  say('Copied');
}
/** Copy, read aloud and share. While this reply is being read, pause and stop take their place. */
export function ReplyActions({ id, text }: { id: string; text: string }) {
  const { reading, status, idle } = usePick(s => ({ reading: s.voice.reading?.id === id ? s.voice.reading : null, status: s.voice.status, idle: !s.talk && !s.hands.on }));
  const c = useColors();
  if (reading) return (
    <View style={at.acts}>
      <View style={at.saying}><Icon name="speaker-high" size={20} color={c.second} /><T size="second" color="second" accessibilityLiveRegion="polite">{reading.paused ? 'Paused' : 'Reading aloud'}</T></View>
      <Do icon={reading.paused ? 'play' : 'pause'} color="text" onPress={() => tell(engine().reading(reading.paused ? 'resume' : 'pause'))}>{reading.paused ? 'Go on' : 'Pause'}</Do>
      <Do icon="stop" color="text" onPress={() => tell(engine().reading('stop'))}>Stop reading</Do>
    </View>
  );
  const aloud = () => {
    if (status === 'ready' || status === 'unsupported') tell(engine().read(id, text));
    else if (status === 'loading') say('Voice is loading. This reply is text only.');
    else if (status === 'downloading') say('The voice is still downloading.');
    else say('This phone has no voice installed.', { label: 'Get it', run: () => push('voice') });
  };
  return (
    <View style={at.acts}>
      <Press label="Copy" style={at.act} onPress={() => copy(text)}><Icon name="copy" size={20} /><T size="second" weight="semi">Copy</T></Press>
      {idle && (
        <Press label="Read aloud" style={at.act} onPress={aloud}><Icon name="speaker-high" size={20} /><T size="second" weight="semi">Read aloud</T></Press>
      )}
      <Press label="Share" style={at.act} onPress={() => tell(engine().shareText(text))}><Icon name="share-network" size={20} /><T size="second" weight="semi">Share</T></Press>
    </View>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, italic: { fontStyle: 'italic' }, mono: { fontFamily: 'monospace', fontWeight: 'normal' }, reply: { gap: 10 },
  code: { flexDirection: 'row', borderRadius: 8, alignItems: 'flex-start' }, codeIn: { padding: 12, paddingRight: 4 },
  tr: { flexDirection: 'row' }, td: { width: 148, paddingVertical: 8, paddingRight: 12 }, head: { marginTop: 6 },
  item: { flexDirection: 'row' }, mark: { minWidth: 22 }, quote: { borderLeftWidth: 3, paddingLeft: 12 }, cut: { maxHeight: TALL, overflow: 'hidden' },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 22, marginTop: 4 },
  act: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7 }, saying: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
});
