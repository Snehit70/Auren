/** Simple: the same three pages on one plain page, with nothing to look at but the words. */
import { memo, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TallField, useKeys } from './Bar';
import { Conversation } from './Conversation';
import { Inbox, Picking } from './Inbox';
import { Foot, Now } from './Now';
import { useScroll } from './scroll';
import { Dot } from './Settings';
import { openSheet, push, show, unseen, useApp, useMood, useName, usePick } from './store';
import type { Page } from './store';
import { Plain, T, useColors, useRoom } from './theme';
import { Hair, IconButton, Press } from './ui';
import { useSpeaking, VoicePage } from './Voice';
import { wire } from './words';

export function PlainShell() { return <Plain><Shell /></Plain>; }

const TITLE: Record<Page, string> = { now: 'Now', conversation: 'Conversation', inbox: 'Inbox' };
function Shell() {
  const c = useColors();
  const { width, foldable } = useRoom();
  const inset = useSafeAreaInsets();
  const s = usePick(a => ({ page: a.page, tall: a.tall, covered: !!a.sheet || a.route.length > 0 || !!a.viewer, hands: a.hands.on, picking: !!a.picked }));
  const speaking = useSpeaking();
  const keys = useKeys();
  const pages: Page[] = foldable ? ['now', 'inbox'] : ['now', 'conversation', 'inbox'];
  const page: Page = foldable && s.page === 'conversation' ? 'now' : s.page;
  const quiet = keys > 0 || s.tall;
  const main = (
    <View style={[at.fill, !foldable && { width: Math.min(width, 640), alignSelf: 'center' }]}>
      {!speaking && !s.tall && (s.picking ? <Pad><Picking /></Pad> : <Tabs pages={pages} on={page} />)}
      <View style={at.fill}>
        {pages.map(p => <Leaf key={p} of={p} open={p === page && !speaking && !s.tall} covered={s.covered} />)}
        {speaking && <View style={at.over}><VoicePage figure /></View>}
        {s.tall && !speaking && <View style={[at.over, { paddingBottom: keys + inset.bottom + 8 }]}><TallField /></View>}
      </View>
      {!(speaking && s.hands) && !s.tall && <View style={{ paddingBottom: keys + inset.bottom }}><Foot typing={quiet} /></View>}
      {speaking && s.hands && <View style={{ height: inset.bottom }} />}
    </View>
  );
  return (
    <View style={[at.fill, { backgroundColor: c.bg, paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]}>
      <Header />
      {foldable ? (
        <View style={[at.fill, at.panes]}>
          <View style={{ width: '46%' }}>
            <Pad><T size="question" weight="bold" style={at.fill} accessibilityRole="header">Conversation</T><More of="conversation" /></Pad>
            <View style={at.fill}><Leaf of="conversation" open covered={s.covered} /></View>
          </View>
          <View style={[at.rule, { backgroundColor: c.hair }]} />
          {main}
        </View>
      ) : main}
    </View>
  );
}
function Pad({ children }: { children: ReactNode }) {
  const { margin } = useRoom();
  return <View style={[at.pad, { paddingLeft: margin, paddingRight: margin - 12 }]}>{children}</View>;
}
function Header() {
  const { margin } = useRoom();
  const name = useName();
  const c = useColors();
  const { words, now } = useMood();
  const s = usePick(a => ({ link: a.link, update: a.update.status === 'available' }));
  const w = wire(s.link, name, now);
  const on = s.link.kind === 'connected';
  return (
    <View style={[at.head, { paddingLeft: margin, paddingRight: margin - 12 }]}>
      <T size="folder" weight="bold" maxFontSizeMultiplier={1.2} style={at.word} importantForAccessibility="no">auren</T>
      <Press label={on ? `${name}, connected, ${words}` : w.long} accessibilityHint="Opens connection details" onPress={() => openSheet({ kind: 'link' })} style={at.name}>
        <Dot kind={w.dot} /><T size="button" weight="semi" maxFontSizeMultiplier={1.4} numberOfLines={1} style={at.shrink}>{on ? name : w.label}</T>
      </Press>
      <View style={[at.bar, { backgroundColor: c.second }]} />
      <IconButton name="gear-six" label={s.update ? 'Settings, update ready' : 'Settings'} dot={s.update} onPress={() => push('settings')} />
    </View>
  );
}
function Tabs({ pages, on }: { pages: Page[]; on: Page }) {
  const c = useColors();
  const { margin, huge } = useRoom();
  const fresh = useApp(unseen);
  return (
    <View>
      <View style={[at.tabs, { paddingLeft: margin, paddingRight: margin - 14 }]} accessibilityRole="tablist">
        <View style={[at.fill, at.list, huge && at.wrap]}>
          {pages.map(p => (
            <Press key={p} role="tab" on={p === on} label={`${TITLE[p]}${p === 'inbox' && fresh ? `, ${fresh} new` : ''}`} onPress={() => show(p)} style={at.tab}>
              <T size="row" weight={p === on ? 'bold' : 'medium'} color={p === on ? 'text' : 'second'} maxFontSizeMultiplier={1.8}>{TITLE[p]}{p === 'inbox' && fresh ? ` ${fresh}` : ''}</T>
              <View style={[at.under, { backgroundColor: p === on ? c.accent : 'transparent' }]} />
            </Press>
          ))}
        </View>
        {on !== 'now' && <More of={on} />}
      </View>
      <Hair />
    </View>
  );
}
const More = ({ of }: { of: Page }) => (
  <IconButton name="dots-three-vertical" weight={1} label={of === 'inbox' ? 'Inbox options' : 'Conversation options'} onPress={() => openSheet({ kind: of === 'inbox' ? 'inboxMenu' : 'conversationMenu' })} />
);
/** Made the first time it is opened, and kept with its place from then on. */
const Leaf = memo(function Leaf({ of, open, covered }: { of: Page; open: boolean; covered: boolean }) {
  const [made, setMade] = useState(open);
  useEffect(() => { if (open) setMade(true); }, [open]);
  const scroll = useScroll(of);
  if (!made && !open) return null;
  const on = open && !covered;
  return (
    <View style={[at.over, at.leaf, !open && at.gone]} pointerEvents={open ? 'auto' : 'none'} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
      {of === 'now' ? <Now on={on} scroll={scroll} /> : of === 'inbox' ? <Inbox on={on} scroll={scroll} /> : <Conversation on={on} scroll={scroll} />}
    </View>
  );
});

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, over: { ...StyleSheet.absoluteFillObject }, leaf: { paddingTop: 10 }, gone: { opacity: 0 }, panes: { flexDirection: 'row' }, rule: { width: 1 },
  pad: { flexDirection: 'row', alignItems: 'center', minHeight: 52 }, head: { flexDirection: 'row', alignItems: 'center', height: 56 },
  word: { flex: 1, letterSpacing: -0.6 }, bar: { width: 1, height: 20, marginLeft: 12, opacity: 0.4 },
  name: { maxWidth: '58%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
  tabs: { flexDirection: 'row', alignItems: 'center' }, list: { flexDirection: 'row', columnGap: 24 }, wrap: { flexWrap: 'wrap' },
  tab: { minHeight: 48, justifyContent: 'flex-end' }, under: { height: 4, marginTop: 9 },
});
