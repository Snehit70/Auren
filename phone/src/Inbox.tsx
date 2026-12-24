/** Inbox: what the PC sent, newest first, by day. */
import { memo, useEffect, useMemo, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { engine, tell } from './engine';
import type { Item } from './engine';
import { ItemRow, remove, share } from './Items';
import { fill, openSheet, useApp, useNow, usePick } from './store';
import { T, useRoom } from './theme';
import { Do, Hair, IconButton, Row } from './ui';
import { day, plural } from './words';
import type { Scroll } from './scroll';

type Pile = { key: string; items: Item[] };
/** Pictures that arrived within half a minute of each other lie in one pile. */
function piles(items: Item[]): Pile[] {
  const out: Pile[] = [];
  for (const i of items) {
    const last = out[out.length - 1];
    const before = last?.items[last.items.length - 1];
    if (last && before && i.kind === 'image' && before.kind === 'image' && before.at - i.at < 30_000) last.items.push(i);
    else out.push({ key: `${i.id}`, items: [i] });
  }
  return out;
}
export const Inbox = memo(function Inbox({ on, scroll }: { on: boolean; scroll: Scroll }) {
  const s = usePick(a => ({ items: a.inbox.items, seen: a.inbox.seen, reset: a.inbox.resetAt, hidden: a.hidden, picked: a.picked, pc: a.paired?.name || 'your PC' }));
  const { margin } = useRoom();
  const now = useNow(30_000, on);
  const items = useMemo(() => s.items.filter(i => !s.hidden.includes(i.id)).sort((a, b) => b.id - a.id), [s.items, s.hidden]);
  // Opening the page marks everything seen, but the dots stay while it is open so you can tell what was new.
  const [was, setWas] = useState(s.seen);
  const newest = items[0]?.id ?? 0;
  useEffect(() => { if (on) setWas(useApp.getState().inbox.seen); }, [on]);
  useEffect(() => { if (on && newest > useApp.getState().inbox.seen) tell(engine().inboxSeen(newest)); }, [on, newest]);
  const days = useMemo(() => {
    const out: { title: string; data: Pile[] }[] = [];
    for (const p of piles(items)) {
      const title = day(p.items[0].at, now);
      if (out[out.length - 1]?.title === title) out[out.length - 1].data.push(p);
      else out.push({ title, data: [p] });
    }
    return out;
  }, [items, now]);
  const pick = (ids: number[]) => useApp.setState(a => {
    const has = a.picked ?? [];
    return { picked: ids.every(i => has.includes(i)) ? has.filter(i => !ids.includes(i)) : [...new Set([...has, ...ids])] };
  });
  return (
    <SectionList
      {...scroll} initialNumToRender={12 + Math.ceil((scroll.contentOffset?.y ?? 0) / 72)} sections={days} keyExtractor={p => p.key} stickySectionHeadersEnabled={false} contentContainerStyle={{ paddingHorizontal: margin, paddingBottom: 24 }}
      ListHeaderComponent={s.reset && now - s.reset < 20_000 ? <T size="second" color="second" style={at.note}>{`${s.pc}'s inbox was reset. Getting the new list.`}</T> : null}
      ListEmptyComponent={
        <View>
          <T style={at.empty}>Nothing here yet. Ask Auren to send a file to your phone.</T>
          <Do icon="keyboard" onPress={() => fill('Send the file I have open to my phone')}>Ask for the open file</Do>
        </View>
      }
      renderSectionHeader={({ section }) => <T size="second" weight="bold" color="second" accessibilityRole="header" style={at.day}>{section.title}</T>}
      ItemSeparatorComponent={() => <Hair style={at.hair} />}
      renderItem={({ item: p }) => {
        const ids = p.items.map(i => i.id);
        return <ItemRow item={p.items[0]} more={p.items.length - 1} ids={ids} isNew={ids.some(i => i > was)} picked={s.picked ? ids.every(i => s.picked!.includes(i)) : undefined} onPick={() => pick(ids)} />;
      }}
    />
  );
});
/** Takes the place of the page's title while things are being picked. */
export function Picking() {
  const { picked, items } = usePick(s => ({ picked: s.picked ?? [], items: s.inbox.items }));
  const chosen = items.filter(i => picked.includes(i.id));
  const files = chosen.filter(i => i.file).map(i => i.id);
  return (
    <View style={at.bar}>
      <IconButton name="x" label="Stop selecting" onPress={() => useApp.setState({ picked: null })} />
      <T size="question" weight="bold" style={at.fill} accessibilityLiveRegion="polite">{picked.length ? `${picked.length} selected` : 'Select'}</T>
      <IconButton name="share-network" label="Share" off={!chosen.length || (files.length !== chosen.length && chosen.length > 1)}
        onPress={() => (files.length > 1 ? tell(engine().shareItems(files)) : share(chosen[0]))} />
      <IconButton name="trash" label="Remove from this phone" off={!picked.length} onPress={() => remove(picked, `${plural(picked.length, 'thing')} removed`)} />
    </View>
  );
}
export function InboxMenu() {
  const any = useApp(s => s.inbox.items.length > 0);
  if (!any) return <T color="second" style={at.empty}>Nothing to select or clear yet.</T>;
  return (
    <>
      <Row icon="check-circle" title="Select" onPress={() => { openSheet(null); useApp.setState({ picked: [] }); }} />
      <Hair />
      <Row icon="trash" title="Clear inbox" onPress={() => openSheet({ kind: 'clearInbox' })} />
    </>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, note: { paddingVertical: 8 }, empty: { marginTop: 8 }, day: { marginTop: 12, marginBottom: 2 }, hair: { marginLeft: 70 },
  bar: { flexDirection: 'row', alignItems: 'center', flex: 1, marginLeft: -12 },
});
