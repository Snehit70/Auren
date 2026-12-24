/** What the PC sent: how one thing looks in a list, and what can be done with it. */
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { engine, tell } from './engine';
import type { FileState, Item } from './engine';
import { Icon } from './icons';
import type { IconName } from './icons';
import { openSheet, say, useApp, usePick } from './store';
import { T, useColors, useRoom } from './theme';
import { IconButton, Press, Progress } from './ui';
import { clock, plural, size } from './words';

const KIND: [RegExp, IconName][] = [
  [/pdf/i, 'file-pdf'], [/zip|tar|gz|7z|rar/i, 'file-zip'], [/^video|\.(mp4|mkv|webm|mov)$/i, 'film-strip'], [/^audio|\.(mp3|ogg|wav|flac|m4a)$/i, 'music-note'],
  [/^text|\.(txt|md|log|csv|json)$/i, 'file-text'], [/^image/i, 'image'],
];
export function iconOf(i: Item): IconName {
  if (i.kind === 'link') return 'link-simple';
  if (i.kind === 'text') return 'text-align-left';
  if (i.kind === 'image') return 'image';
  const words = `${i.file?.mime ?? ''} ${i.file?.name ?? i.title}`;
  return KIND.find(([r]) => words.split(' ').some(w => r.test(w)))?.[1] ?? 'file';
}
export const site = (url = '') => /^[a-z]+:\/\/(?:www\.)?([^/?#:]+)/i.exec(url)?.[1] ?? url;
export const nameOf = (i: Item) => i.title || i.file?.name || (i.kind === 'link' ? site(i.url) : i.text ?? '');
export const fileOf = (i: Item) => (s: { files: Record<string, FileState> }): FileState | undefined => s.files[i.id];

/** Pictures come by themselves when they are small enough not to be a surprise. The rest waits for a tap. */
export function usePicture(i: Item | undefined): FileState | undefined {
  const { f, on } = usePick(s => ({ f: i && s.files[i.id], on: s.link.kind === 'connected' }));
  const want = !!i && i.kind === 'image' && !f && on && (i.file?.size ?? 0) < 6_000_000;
  const id = i?.id;
  useEffect(() => { if (want && id !== undefined) tell(engine().fetchFile(id)); }, [want, id]);
  return f;
}
/** 48 dp: the picture itself, or what kind of thing it is. On coral paper files are white slips and pictures are prints. */
export function Thumb({ item, more = 0, big }: { item: Item; more?: number; big?: boolean }) {
  const c = useColors();
  const f = usePicture(item);
  const print = c.paper !== null;
  const picture = item.kind === 'image' && f?.path;
  const w = big ? 72 : 52;
  const face = picture
    ? <Image source={{ uri: `file://${f.path}` }} resizeMode="cover" fadeDuration={160} style={{ flex: 1, borderRadius: print ? 2 : 8 }} />
    : <View style={at.mid}><Icon name={iconOf(item)} size={26} color={print && item.kind !== 'text' && item.kind !== 'link' ? '#18151B' : c.text} /></View>;
  const slip = print && (item.kind === 'image' || item.kind === 'file');
  return (
    <View style={{ width: w + 4, height: w }}>
      {more > 0 && print && <View style={[at.print, at.under2, { width: w, height: w }]} />}
      {more > 0 && print && <View style={[at.print, at.under1, { width: w, height: w }]} />}
      <View style={[{ width: w, height: w }, slip ? at.print : print ? null : { backgroundColor: c.quiet, borderRadius: 8, overflow: 'hidden' }]}>{face}</View>
      {more > 0 && !print && <View style={at.count}><T size="small" weight="bold" tint="#FFFFFF">{`+${more}`}</T></View>}
    </View>
  );
}

/** What went wrong with a download, in words. */
export function failure(f: FileState | undefined, pc: string): string {
  switch (f?.failed) {
    case undefined: return '';
    case 'space': return 'Not enough space on this phone.';
    case 'gone': return `This file is no longer on ${pc}.`;
    case 'offline': return `On ${pc}. Opens when it's back.`;
    default: return 'Download stopped.';
  }
}
export async function open(i: Item, pc: string) {
  const r = await engine().openItem(i.id);
  if (r === 'noapp') say('No app here opens this file type.');
  else if (r === 'gone') say(`This file is no longer on ${pc}.`);
}
export async function keep(i: Item): Promise<boolean> {
  const r = await engine().keepFile(i.id);
  if (r === 'saved') say('Saved to Downloads');
  else if (r === 'space') say("Couldn't save. Not enough space.", { label: 'Free space', run: () => tell(engine().settings('storage')) });
  else if (r === 'failed') say("Couldn't save.");
  return r === 'saved';
}
export const share = (i: Item) => (i.file ? tell(engine().shareItems([i.id])) : tell(engine().shareText(i.url || i.text || i.title)));

/** Hidden at once, gone for good after five seconds unless it is put back. */
export function remove(ids: number[], words: string) {
  const set = useApp.setState;
  set(s => ({ hidden: [...s.hidden, ...ids], picked: null, viewer: null }));
  const t = setTimeout(() => {
    tell(engine().removeItems(ids).then(() => set(s => ({ hidden: s.hidden.filter(i => !ids.includes(i)) }))));
  }, 5000);
  say(words, { label: 'Undo', run: () => { clearTimeout(t); set(s => ({ hidden: s.hidden.filter(i => !ids.includes(i)) })); } });
}

/** One row: the thing, its name, how big and when, and the one action it needs most. */
export function ItemRow({ item, more = 0, ids, isNew, picked, onPick }: {
  item: Item; more?: number; ids: number[]; isNew?: boolean; picked?: boolean; onPick?: () => void;
}) {
  const c = useColors();
  const { huge } = useRoom();
  const { f, pc, on, picking } = usePick(s => ({ f: s.files[item.id], pc: s.paired?.name || 'your PC', on: s.link.kind === 'connected', picking: s.picked !== null }));
  const loading = !!f && !f.path && !f.failed;
  const bad = failure(f, pc);
  const away = !!item.file && !f?.path && !on;
  const title = more ? `${more + 1} images` : nameOf(item);
  const small = [more ? '' : item.kind === 'link' ? site(item.url) : item.file ? size(item.file.size) : '', clock(item.at)].filter(Boolean).join(', ');
  const tap = () => {
    if (picking) return onPick?.();
    if (item.kind === 'link') return openSheet({ kind: 'open', url: item.url ?? '' });
    if (f?.failed === 'gone') return remove(ids, 'Removed');
    useApp.setState({ viewer: ids });
  };
  let right: ReactNode = null;
  if (picking) right = picked ? <Icon name="check-circle" weight={2} /> : <View style={[at.ring, { borderColor: c.second }]} />;
  else if (loading) right = <IconButton name="x" size={20} label={`Cancel ${title}`} onPress={() => tell(engine().cancelFile(item.id))} />;
  else if (f?.failed && f.failed !== 'gone' && f.failed !== 'offline') right = <IconButton name="arrows-clockwise" size={22} label={`Try again, ${title}`} onPress={() => tell(engine().fetchFile(item.id))} />;
  else if (item.kind === 'text') right = <IconButton name="copy" size={22} label="Copy" onPress={() => { tell(engine().copy(item.text ?? '', false)); say('Copied'); }} />;
  else if (item.kind === 'link') right = <IconButton name="arrow-square-out" size={22} label="Open the link" onPress={tap} />;
  else if (item.kind === 'file' && !f?.path) right = <IconButton name="download-simple" size={22} off={!on} label={`Download ${title}`} onPress={() => tell(engine().fetchFile(item.id))} />;
  return (
    <View style={[at.row, away && at.faded]}>
      <Press style={at.tap} onPress={tap} onLongPress={onPick} on={picked}
        label={[isNew && 'New', title, item.kind === 'text' && item.title ? item.text?.slice(0, 200) : '', small, bad].filter(Boolean).join(', ')}
        accessibilityHint={picking ? undefined : 'Hold to select'}>
        <Thumb item={item} more={more} />
        <View style={at.fill}>
          <View style={at.line}>
            {isNew && <View style={[at.dot, { backgroundColor: c.accent }]} />}
            <T size="row" weight="semi" numberOfLines={item.kind === 'text' ? 3 : huge ? 4 : 2} style={at.shrink}>{title}</T>
          </View>
          {item.kind === 'text' && !!item.title && !!item.text && item.text !== item.title && <T size="second" numberOfLines={3}>{item.text}</T>}
          {loading && f.total
            ? <><T size="second" color="second" numbers>{`${f.done ?? 0} of ${f.total} MB`}</T><Progress done={f.done ?? 0} total={f.total} label={`Downloading ${title}`} /></>
            : loading ? <T size="second" color="second">Downloading</T>
              : <T size="second" color={bad && f?.failed !== 'offline' ? 'bad' : 'second'} style={at.gap}>{bad || (away ? `On ${pc}. Opens when it's back.` : small)}</T>}
        </View>
      </Press>
      {right}
    </View>
  );
}
/** Files that came with a request, right under its reply. */
export function Attached({ ids }: { ids: number[] }) {
  const { items, hidden } = usePick(s => ({ items: s.inbox.items, hidden: s.hidden }));
  const mine = items.filter(i => ids.includes(i.id) && !hidden.includes(i.id));
  if (!mine.length) return null;
  return <View style={at.attached} accessibilityLabel={plural(mine.length, 'thing')}>{mine.map(i => <ItemRow key={i.id} item={i} ids={[i.id]} />)}</View>;
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, mid: { flex: 1, alignItems: 'center', justifyContent: 'center' }, gap: { marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72 }, tap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }, faded: { opacity: 0.6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 }, dot: { width: 9, height: 9, borderRadius: 5 }, ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, margin: 13 },
  print: { backgroundColor: '#FFFDF8', padding: 3, borderRadius: 4, elevation: 3 },
  under1: { position: 'absolute', transform: [{ rotate: '5deg' }], left: 3, top: 1 }, under2: { position: 'absolute', transform: [{ rotate: '-6deg' }], left: 0, top: 2 },
  count: { position: 'absolute', right: 6, bottom: 2, backgroundColor: '#000000A6', borderRadius: 6, paddingHorizontal: 5 }, attached: { marginTop: 8 },
});
