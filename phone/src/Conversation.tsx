/** Conversation: every request this phone knows, oldest at the top, the newest where you are. */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, StyleSheet, TextInput, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { engine, tell } from './engine';
import type { Line } from './engine';
import { Icon } from './icons';
import { act, loadAll, loadOlder, openSheet, useApp, useNow, usePick } from './store';
import { face, T, useColors, useRoom } from './theme';
import { Turn } from './Turn';
import { Do, Hair, IconButton, Press, Row, Spin } from './ui';
import { clock, day } from './words';
import type { Scroll } from './scroll';

export const Conversation = memo(function Conversation({ on, scroll }: { on: boolean; scroll: Scroll }) {
  const s = usePick(a => ({ lines: a.lines, ids: a.ids, older: a.older, find: a.find, fresh: a.fresh, pc: a.paired?.name || 'your PC', keep: a.prefs.history, own: a.own }));
  const c = useColors();
  const { margin } = useRoom();
  const live = s.ids.some(i => s.lines[i]?.how === 'sent' || s.lines[i]?.how === 'stopping');
  const now = useNow(live ? 1000 : 30_000, on);
  const list = useRef<FlatList<Line>>(null);
  const [far, setFar] = useState(false);
  const [news, setNews] = useState(false);
  const words = s.find?.trim().toLowerCase() ?? '';
  const searching = s.find !== null;
  useEffect(() => { if (searching) tell(loadAll()); }, [searching]);
  // Newest first, because the list hangs from its bottom: it stays at the end by itself and keeps its place above it.
  const rows = useMemo(() => {
    const all = s.ids.map(i => s.lines[i]).filter((l): l is Line => !!l).reverse();
    return words ? all.filter(l => !l.fresh && `${l.text} ${l.reply}`.toLowerCase().includes(words)) : searching ? [] : all;
  }, [s.ids, s.lines, words, searching]);
  const mark = useMemo(() => { const i = rows.findIndex(l => l.fresh); return i < 0 ? Infinity : i; }, [rows]);
  const newest = rows[0];
  const last = useRef('');
  const tag = newest ? `${newest.id}/${!!newest.reply}` : '';
  useEffect(() => {
    if (last.current && tag && tag !== last.current && far && newest?.reply) setNews(true);
    last.current = tag;
  }, [tag, far, newest]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const away = e.nativeEvent.contentOffset.y > 160;
    setFar(away);
    if (!away) setNews(false);
    scroll.onScroll?.(e);
  }, [scroll]);
  const row = useCallback(({ item, index }: { item: Line; index: number }) => {
    if (item.fresh) return (
      <View style={at.fresh}>
        <Hair /><T size="second" weight="semi" color="second" center>{`Fresh start, ${clock(item.at)}`}</T>
        <T size="second" color="second" center>Earlier. Auren doesn't remember this part.</T><Hair />
      </View>
    );
    const above = rows[index + 1];
    const group = !above || above.fresh || item.at - above.at > 30 * 60_000 || new Date(above.at).getDate() !== new Date(item.at).getDate();
    return (
      <View style={at.row}>
        {group ? <T size="second" weight="semi" color="second" style={at.day} accessibilityRole="header">{`${day(item.at, now)}, ${clock(item.at)}`}</T> : <Hair style={at.hair} />}
        <Turn line={item} now={now} />
        {searching && item.id !== s.own && <Do icon="trash" color="text" onPress={() => act(item, 'delete')}>Delete from this phone</Do>}
      </View>
    );
  }, [rows, now, searching, s.own]);
  return (
    <View style={at.fill}>
      {searching && <Search />}
      {!!s.fresh && !searching && (
        <View style={[at.top, { marginHorizontal: margin }]}>
          <T size="second" weight="semi" style={at.fill}>
            {s.fresh === 'waiting' ? 'Starting fresh when this finishes' : s.fresh === 'sending' ? 'Starting fresh' : s.fresh === 'offline' ? `Connect to ${s.pc} to start fresh.` : `${s.pc} couldn't start fresh.`}
          </T>
          {s.fresh === 'sending' ? <Spin /> : <Do color="text" onPress={() => tell(engine().startFresh(false))}>{s.fresh === 'waiting' ? 'Cancel' : 'Close'}</Do>}
        </View>
      )}
      {rows.length === 0 ? (
        <View style={{ paddingHorizontal: margin, paddingTop: 8 }}>
          <T>{words ? 'No match on this phone.' : searching ? 'Your words and the replies, as far back as this phone keeps them.'
            : s.keep === 0 ? 'Nothing said yet. History is off, so nothing is kept after you close the app.' : 'Nothing said yet. What you ask and what Auren answers stays here.'}</T>
        </View>
      ) : (
        <FlatList ref={list} {...scroll} onScroll={onScroll} scrollEventThrottle={32} inverted={!searching} data={rows} keyExtractor={l => l.id} renderItem={row}
          extraData={mark} initialNumToRender={6} windowSize={7} keyboardShouldPersistTaps="handled" maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 120 }}
          contentContainerStyle={[{ paddingHorizontal: margin }, searching ? at.found : at.said]} onEndReached={() => { if (s.older) tell(loadOlder()); }} onEndReachedThreshold={1.2} />
      )}
      {far && !searching && (
        <Press label={news ? 'New reply, jump to it' : 'Jump to the latest'} onPress={() => { list.current?.scrollToOffset({ offset: 0, animated: true }); setNews(false); }}
          style={[at.jump, { backgroundColor: c.raised }]}>
          {news && <T size="second" weight="semi">New reply</T>}<Icon name="arrow-down" size={22} />
        </Press>
      )}
    </View>
  );
});
function Search() {
  const c = useColors();
  const { margin } = useRoom();
  const find = useApp(s => s.find ?? '');
  const close = () => useApp.setState({ find: null });
  useEffect(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; }); return () => b.remove(); }, []);
  return (
    <View style={[at.search, { marginHorizontal: margin, borderBottomColor: c.text }]}>
      <Icon name="magnifying-glass" size={20} color={c.second} />
      <TextInput autoFocus value={find} onChangeText={t => useApp.setState({ find: t })} placeholder="Search what this phone has" placeholderTextColor={c.second}
        accessibilityLabel="Search what this phone has" returnKeyType="search" selectionColor={c.accent} style={[at.field, face('regular'), { color: c.text }]} />
      <IconButton name="x" size={20} label="Close search" onPress={close} />
    </View>
  );
}
export function ConversationMenu() {
  const any = useApp(s => s.ids.length > 0);
  return (
    <>
      <Row icon="sparkle" title="Start fresh" onPress={() => openSheet({ kind: 'fresh' })} />
      <Hair />
      <Row icon="magnifying-glass" title="Search" onPress={() => { openSheet(null); useApp.setState({ find: '' }); }} />
      {any && <><Hair /><Row icon="trash" title="Clear history" onPress={() => openSheet({ kind: 'clearHistory' })} /></>}
    </>
  );
}
const at = StyleSheet.create({
  fill: { flex: 1 }, row: { paddingBottom: 14 }, day: { marginTop: 6, marginBottom: 10 }, hair: { marginBottom: 16 }, fresh: { gap: 10, paddingVertical: 18 },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 12 }, said: { paddingTop: 12, paddingBottom: 8 }, found: { paddingTop: 12, paddingBottom: 24 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderBottomWidth: 2 }, field: { flex: 1, fontSize: 17, paddingVertical: 8 },
  jump: { position: 'absolute', right: 16, bottom: 12, minHeight: 48, minWidth: 48, paddingHorizontal: 13, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 4 },
});
