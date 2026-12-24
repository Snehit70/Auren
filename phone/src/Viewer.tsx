/** One thing from the Inbox, full size: a picture, a text, or a file with what can be done with it. */
import { useState } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engine, tell } from './engine';
import type { Item } from './engine';
import { Icon } from './icons';
import type { IconName } from './icons';
import { failure, iconOf, keep, nameOf, open, remove, share, usePicture } from './Items';
import { say, useApp, usePick } from './store';
import { COLORS, Painted, T, useColors, useRoom } from './theme';
import { Button, IconButton, Press, Progress } from './ui';
import { clock, day, size } from './words';

const close = () => useApp.setState({ viewer: null });
export function Viewer({ ids }: { ids: number[] }) {
  const items = useApp(s => s.inbox.items);
  const list = ids.map(id => items.find(i => i.id === id)).filter((i): i is Item => !!i);
  // Pictures are looked at on black, whatever the look. Words keep the page's colours.
  const dark = list[0]?.kind === 'image';
  const body = <Sheet list={list} />;
  return dark ? <Painted with={{ ...COLORS.simple.dark, bg: '#000000' }}>{body}</Painted> : body;
}
function Sheet({ list }: { list: Item[] }) {
  const c = useColors();
  const inset = useSafeAreaInsets();
  const { width, height, margin } = useRoom();
  const pc = useApp(s => s.paired?.name || 'your PC');
  const [n, setN] = useState(0);
  const y = useSharedValue(0);
  // Words scroll, so only pictures and files are pulled down to close.
  const pan = Gesture.Pan().enabled(list[0]?.kind !== 'text').activeOffsetY([-10000, 14]).failOffsetX([-14, 14])
    .onUpdate(e => { y.value = Math.max(0, e.translationY); })
    .onEnd(e => { if (e.translationY > 110 || e.velocityY > 1000) runOnJS(close)(); else y.value = withTiming(0, { duration: 160 }); });
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const item = list[Math.min(n, list.length - 1)];
  const file = useApp(s => (item ? s.files[item.id] : undefined));
  if (!item) return (
    <View style={[StyleSheet.absoluteFill, at.gone, { backgroundColor: c.bg }]} accessibilityViewIsModal>
      <T center>That isn't here any more.</T><Button onPress={close}>Close</Button>
    </View>
  );
  const text = item.kind === 'text';
  const gone = file?.failed === 'gone';
  const act = (name: IconName, label: string, run: () => void) => (
    <Press key={label} label={label} style={at.act} onPress={run}><Icon name={name} /><T size="second" weight="semi">{label}</T></Press>
  );
  const all = list.length > 1 && item.file;
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, paddingTop: inset.top }]}>
      <View style={at.top}>
        <IconButton name="arrow-left" label="Back" onPress={close} />
        <View style={at.fill}>
          <T size="row" weight="bold" numberOfLines={1}>{list.length > 1 ? `${n + 1} of ${list.length}` : nameOf(item)}</T>
          <T size="second" color="second" numberOfLines={1}>{[item.file && size(item.file.size), `${day(item.at, Date.now())}, ${clock(item.at)}`].filter(Boolean).join(', ')}</T>
        </View>
        <IconButton name="trash" label="Remove from this phone" onPress={() => remove(list.map(i => i.id), 'Removed')} />
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[at.fill, move]}>
          {text ? <ScrollView contentContainerStyle={{ padding: margin }}><T selectable>{item.text || item.title}</T></ScrollView>
            : item.kind === 'image' ? (
              <FlatList horizontal pagingEnabled data={list} keyExtractor={i => `${i.id}`} showsHorizontalScrollIndicator={false}
                getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                onMomentumScrollEnd={e => setN(Math.round(e.nativeEvent.contentOffset.x / width))}
                renderItem={({ item: i }) => <Picture item={i} width={width} height={height - inset.top - inset.bottom - 150} pc={pc} />} />
            ) : <Slip item={item} pc={pc} />}
        </Animated.View>
      </GestureDetector>
      <View style={[at.acts, { paddingBottom: inset.bottom + 8 }]}>
        {text ? [
          act('copy', 'Copy', () => { tell(engine().copy(item.text ?? '', false)); say('Copied'); }),
          act('share-network', 'Share', () => share(item)),
        ] : gone ? [act('trash', 'Remove', () => remove([item.id], 'Removed'))] : [
          act('arrow-square-out', 'Open', () => tell(open(item, pc))),
          act('download-simple', all ? 'Save all' : 'Save', () => tell((async () => { for (const i of list) if (!(await keep(i))) break; })())),
          act('share-network', 'Share', () => (all ? tell(engine().shareItems(list.map(i => i.id))) : share(item))),
        ]}
      </View>
    </Animated.View>
  );
}
function Picture({ item, width, height, pc }: { item: Item; width: number; height: number; pc: string }) {
  const f = usePicture(item);
  if (f?.path) return <Image source={{ uri: `file://${f.path}` }} resizeMode="contain" style={{ width, height }} accessibilityLabel={nameOf(item)} />;
  return <View style={{ width, height }}><Slip item={item} pc={pc} /></View>;
}
/** A file, or a picture that isn't here yet. */
function Slip({ item, pc }: { item: Item; pc: string }) {
  const { f, on } = usePick(s => ({ f: s.files[item.id], on: s.link.kind === 'connected' }));
  const bad = failure(f, pc);
  const loading = !!f && !f.path && !f.failed;
  return (
    <View style={at.slip}>
      <Icon name={iconOf(item)} size={72} />
      <T size="question" weight="bold" center>{nameOf(item)}</T>
      {bad ? <T center color={f?.failed === 'offline' ? 'second' : 'bad'}>{bad}</T> : !f?.path && !loading && !on ? <T center color="second">{`On ${pc}. Opens when it's back.`}</T> : null}
      {loading && (
        <View style={at.wide}>
          <T size="second" color="second" center numbers>{f.total ? `${f.done ?? 0} of ${f.total} MB` : 'Downloading'}</T>
          <Progress done={f.done ?? 0} total={f.total ?? 0} label="Downloading" />
          <Button kind="quiet" style={at.gap} onPress={() => tell(engine().cancelFile(item.id))}>Cancel</Button>
        </View>
      )}
      {!f?.path && !loading && on && f?.failed !== 'gone' && (
        <Button kind="quiet" icon={bad ? 'arrows-clockwise' : 'download-simple'} onPress={() => tell(engine().fetchFile(item.id))}>{bad ? 'Try again' : 'Download'}</Button>
      )}
    </View>
  );
}
const at = StyleSheet.create({
  fill: { flex: 1 }, top: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 8, gap: 4 }, gap: { marginTop: 16 },
  acts: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 8 }, act: { minWidth: 88, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4 },
  slip: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32 }, wide: { width: 240, gap: 4 }, gone: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
});
