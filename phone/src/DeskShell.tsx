/** Companion: the miniature desk, and three paper folders that come up over it. */
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TallField, useKeys } from './Bar';
import { Conversation } from './Conversation';
import { Desk, FLOOR, PLATE } from './Desk';
import { Folder, notch } from './Folder';
import { Icon } from './icons';
import type { IconName } from './icons';
import { Inbox, Picking } from './Inbox';
import { Mascot } from './Mascot';
import { Foot, Now, NowShort } from './Now';
import { useScroll } from './scroll';
import { Dot } from './Settings';
import { lower, openSheet, push, show, unseen, useApp, useMood, useName, usePick } from './store';
import type { Page } from './store';
import { COLORS, Painted, Paper, T, useDark, useRoom } from './theme';
import { IconButton, Press } from './ui';
import { useSpeaking, VoicePage } from './Voice';
import { plural, wire } from './words';

const ORDER: Page[] = ['inbox', 'conversation', 'now'];
const SPRING = { damping: 24, stiffness: 240, mass: 0.9 };
const NAME: Record<Page, { icon: IconName; title: string }> = {
  inbox: { icon: 'tray', title: 'Inbox' }, conversation: { icon: 'chats-circle', title: 'Conversation' }, now: { icon: 'asterisk', title: 'Now' },
};
/** 0 is folders down on the desk, 1 is one of them up under the desk, 2 is that one filling the screen. */
type Level = 0 | 1 | 2;

export function DeskShell() {
  const room = useRoom();
  const { height: H, wide } = room;
  const inset = useSafeAreaInsets();
  const dark = useDark();
  const c = COLORS.companion[dark ? 'dark' : 'light'];
  const s = usePick(a => ({ page: a.page, raised: a.raised, tall: a.tall, find: a.find !== null, under: a.route.length > 0 || !!a.viewer, covered: !!a.sheet || a.route.length > 0 || !!a.viewer, fresh: unseen(a), hands: a.hands.on }));
  const { mood, words, now } = useMood();
  const speaking = useSpeaking();
  const keys = useKeys();
  const still = useReducedMotion();
  const step = useApp(a => a.lines[a.own]?.steps.findLast(x => x.how === 'running')?.tool ?? '');

  const pane = wide ? Math.round(room.width * 0.4) : room.width;
  const left = wide ? pane : 0;
  const W = room.width - left;
  const k = pane / PLATE.w;
  // The scene starts low enough for the app's name to stand clear of the plant.
  const drop = Math.max(0, inset.top + 46 - 103 * k);
  const line = Math.min(room.fontScale, 1.6);
  const gap = Math.round(34 * line + 34);
  const [short, setShort] = useState(170);
  const [footRest, setFootRest] = useState(76 + inset.bottom);
  const [foot, setFoot] = useState(76 + inset.bottom);
  // Room for the desk is what the folders leave, in steps, so a line more or less doesn't move the whole page.
  const needed = Math.ceil((gap * 3 + short + footRest + 14) / 20) * 20;
  const strip = inset.top + 56;
  const deskH = wide ? inset.top + 16 : room.huge ? strip : Math.max(H * 0.22, Math.min(H * 0.54, PLATE.floor * k + drop, 420, H - needed));
  const rest: Record<Page, number> = { inbox: deskH, conversation: deskH + gap, now: deskH + gap * 2 };

  const [full, setFull] = useState(false);
  const page: Page = s.raised ? s.page : 'now';
  const typing = keys > 0;
  const level: Level = speaking ? 1 : s.tall || typing || s.find ? 2 : !s.raised ? 0 : full || room.huge || H < 640 ? 2 : 1;
  useEffect(() => { if (!s.raised) setFull(false); }, [s.raised]);
  useEffect(() => { setFull(false); }, [s.page]);
  const grow = useCallback(() => setFull(true), []);
  const front: Page = speaking ? 'now' : page;
  const up = wide ? deskH : level === 2 ? strip : speaking ? Math.max(strip, Math.min(rest.inbox, H * 0.4)) : Math.min(rest.inbox, Math.max(H * 0.36, W * 0.79));

  const inboxY = useSharedValue(rest.inbox);
  const talkY = useSharedValue(rest.conversation);
  const nowY = useSharedValue(rest.now);
  const y = useMemo<Record<Page, SharedValue<number>>>(() => ({ inbox: inboxY, conversation: talkY, now: nowY }), [inboxY, talkY, nowY]);
  const [nudge, setNudge] = useState(0);
  const place = (p: Page) => {
    if (level === 0) return rest[p];
    const i = ORDER.indexOf(p) - ORDER.indexOf(front);
    return i > 0 ? H + 20 : i === 0 ? up : Math.max(rest[p], up);
  };
  const spots = ORDER.map(place);
  useEffect(() => {
    ORDER.forEach((p, i) => { y[p].value = still ? spots[i] : withSpring(spots[i], SPRING); });
  }, [spots.join(), still, nudge, y]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Where a dragged folder goes when it is let go. */
  const settle = useCallback((p: Page, dy: number, vy: number) => {
    const rising = dy < -36 || vy < -600;
    const falling = dy > 48 || vy > 700;
    if (level === 0) { if (rising) show(p); }
    else if (rising) setFull(true);
    else if (falling) {
      if (level === 2 && full && dy < H * 0.4) setFull(false);
      else lower();
    }
    setNudge(n => n + 1);
  }, [level, full, H]);
  const tap = useCallback((p: Page) => { if (level === 0) show(p); else lower(); }, [level]);

  const scene = useAnimatedStyle(() => {
    const seen = wide ? H : Math.min(inboxY.value, talkY.value, nowY.value);
    return { transform: [{ translateY: drop - Math.min(190 * k + drop, Math.max(0, 374 * k + drop - seen)) }] };
  });
  const bar = useAnimatedStyle(() => {
    const seen = wide ? H : Math.min(inboxY.value, talkY.value, nowY.value);
    return { opacity: interpolate(seen, [strip, strip + 100], [1, 0], 'clamp') };
  });
  const stripped = !wide && (level === 2 || (level === 0 && room.huge));
  const body = H - up - foot;
  const title = gap - 4;
  const unlit = mood === 'off' || mood === 'waking';
  return (
    <View style={[at.fill, { backgroundColor: c.bg }]}>
      {!s.under && <StatusBar style={dark || (unlit && !stripped) ? 'light' : 'dark'} />}
      <View style={[at.desk, { width: pane, height: wide ? H : Math.min(H, PLATE.h * k + drop + 40), backgroundColor: FLOOR[mood === 'off' ? 'off' : dark ? 'night' : 'day'] }]}>
        <Animated.View style={[at.scene, scene]}><Desk width={pane} dark={dark} mood={mood} tool={step} run={!s.covered && (wide || !stripped)} above={drop > 0} /></Animated.View>
        {!stripped && <Header />}
        {!wide && (
          <Animated.View pointerEvents={stripped ? 'auto' : 'none'} importantForAccessibility={stripped ? 'auto' : 'no-hide-descendants'} style={[at.strip, { backgroundColor: c.bg, paddingTop: inset.top, height: strip + 60 }, bar]}>
            <Painted with={c}><Strip words={words} now={now} level={level} /></Painted>
          </Animated.View>
        )}
      </View>
      <View style={[at.stack, { left, width: W }]} pointerEvents="box-none">
        {ORDER.map(p => {
          const here = front === p;
          const open = here && level > 0;
          return (
            <Slider key={p} y={y[p]} id={p} settle={settle} width={W} height={H}
              head={
                <Press label={`${NAME[p].title}${p === 'inbox' && s.fresh ? `, ${s.fresh} new` : ''}`} accessibilityHint={open ? 'Lowers it' : 'Opens it'} onPress={() => tap(p)} style={[at.title, { height: title, paddingLeft: room.margin }]}>
                  {open && <View style={at.grab} />}
                  <Icon name={NAME[p].icon} weight={1} size={26} />
                  <T size="title" weight="bold" maxFontSizeMultiplier={1.6} numberOfLines={1}>{NAME[p].title}{p === 'inbox' && s.fresh ? ` ${s.fresh}` : ''}</T>
                </Press>
              }
              bare={(speaking && p === 'now') || (open && p === 'inbox')} >
              {p === 'now' && (
                <Show on={level === 0} style={[at.short, { top: title + 6, maxHeight: Math.max(0, H - rest.now - foot - title - 6) }]}>
                  <Pressable accessible={false} onPress={() => show('now')} style={{ paddingHorizontal: room.margin }} onLayout={e => setShort(e.nativeEvent.layout.height)}><NowShort /></Pressable>
                </Show>
              )}
              {speaking && p === 'now' ? (
                <View style={[at.page, { top: notch(W) + 10, height: Math.max(80, H - up - notch(W) - 10 - (s.hands ? inset.bottom : foot)) }]}><VoicePage /></View>
              ) : open && s.tall ? (
                <View style={[at.page, { top: notch(W) + 10, height: Math.max(80, H - up - notch(W) - 10 - (keys || 8) - inset.bottom) }]}><TallField /></View>
              ) : (
                <Leaf of={p} open={open} covered={s.covered} top={p === 'now' ? title + 6 : Math.max(title, notch(W) + 50)} height={body} grow={grow} />
              )}
              {open && p !== 'now' && !speaking && <Tools of={p} top={notch(W)} margin={room.margin} />}
            </Slider>
          );
        })}
        {!(speaking && s.hands) && !s.tall && (
          <Paper of={front}>
            <View style={[at.foot, { paddingBottom: keys + inset.bottom }]} onLayout={e => { const h = e.nativeEvent.layout.height; setFoot(h); if (!keys && !speaking) setFootRest(h); }}><Foot typing={typing} /></View>
          </Paper>
        )}
      </View>
    </View>
  );
}

/** One folder on its way up or down. Its tab can be dragged; what is in it scrolls. */
function Slider({ y, id, settle, width, height, head, bare, children }: {
  y: SharedValue<number>; id: Page; settle: (p: Page, dy: number, vy: number) => void; width: number; height: number; head: ReactNode; bare: boolean; children: ReactNode;
}) {
  const from = useSharedValue(0);
  const top = useSafeAreaInsets().top + 40;
  const picking = useApp(s => id === 'inbox' && !!s.picked);
  const pan = useMemo(() => Gesture.Pan().activeOffsetY([-10, 10]).failOffsetX([-30, 30])
    .onStart(() => { from.value = y.value; })
    .onUpdate(e => { y.value = Math.max(top, from.value + e.translationY); })
    .onEnd(e => { runOnJS(settle)(id, e.translationY, e.velocityY); }), [from, y, settle, id, top]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Paper of={id}>
      <Animated.View style={[at.folder, { width, height }, move]}>
        <Folder of={id} width={width} height={height} />
        <GestureDetector gesture={pan}>
          <View collapsable={false} style={at.head}>{!(bare && (id === 'now' || picking)) && head}</View>
        </GestureDetector>
        {children}
      </Animated.View>
    </Paper>
  );
}
/** A page's list, made the first time its folder opens and kept from then on. */
const Leaf = memo(function Leaf({ of, open, covered, top, height, grow }: { of: Page; open: boolean; covered: boolean; top: number; height: number; grow: () => void }) {
  const [made, setMade] = useState(open);
  const [h, setH] = useState(height - top);
  useEffect(() => { if (open) { setMade(true); setH(height - top); } }, [open, height, top]);
  const scroll = useScroll(of, grow);
  if (!made) return null;
  const on = open && !covered;
  return (
    <Show on={open} style={[at.page, { top, height: Math.max(40, h) }]}>
      {of === 'now' ? <Now on={on} scroll={scroll} /> : of === 'inbox' ? <Inbox on={on} scroll={scroll} /> : <Conversation on={on} scroll={scroll} />}
    </Show>
  );
});
function Show({ on, style, children }: { on: boolean; style: object; children: ReactNode }) {
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: on ? 180 : 90 }); }, [on, o]);
  const fade = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[style, fade]}>{children}</Animated.View>;
}
/** What a raised folder can do, on the right under its tab. */
function Tools({ of, top, margin }: { of: Page; top: number; margin: number }) {
  const picking = useApp(s => of === 'inbox' && !!s.picked);
  if (picking) return <Animated.View entering={FadeIn.duration(140)} style={[at.tools, { top, left: margin, right: margin - 12 }]}><Picking /></Animated.View>;
  return (
    <Animated.View entering={FadeIn.duration(140)} style={[at.tools, { top, right: margin - 14 }]}>
      {of === 'conversation' && <IconButton name="magnifying-glass" label="Search" onPress={() => useApp.setState({ find: '' })} />}
      <IconButton name="dots-three-vertical" weight={1} label={of === 'inbox' ? 'Inbox options' : 'Conversation options'} onPress={() => openSheet({ kind: of === 'inbox' ? 'inboxMenu' : 'conversationMenu' })} />
    </Animated.View>
  );
}

/** Over the desk: whose PC this is, how it is, and the way to settings. The desk itself is one thing to a screen reader. */
function Header() {
  const inset = useSafeAreaInsets();
  const dark = useDark();
  const { mood, words, now } = useMood();
  const name = useName();
  const s = usePick(a => ({ link: a.link, update: a.update.status === 'available', fresh: unseen(a) }));
  const w = wire(s.link, name, now);
  // An unlit desk is dark by day too.
  const c = COLORS.companion[dark || mood === 'off' || mood === 'waking' ? 'dark' : 'light'];
  const { margin } = useRoom();
  const on = s.link.kind === 'connected';
  return (
    <Painted with={c}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" onPress={() => openSheet({ kind: 'link' })}
        accessibilityLabel={`${on ? `${name}, connected, ${words}` : w.long}${s.fresh ? `, ${plural(s.fresh, 'new thing')} in the inbox` : ''}`} accessibilityHint="Opens connection details" />
      <View style={[at.top, { paddingTop: inset.top + 2, paddingLeft: margin, paddingRight: margin - 12 }]} pointerEvents="box-none">
        <T size="folder" weight="bold" maxFontSizeMultiplier={1.2} style={at.word} importantForAccessibility="no" pointerEvents="none">auren</T>
        <View style={at.name} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          <Dot kind={w.dot} /><T size="button" weight="semi" maxFontSizeMultiplier={1.4} numberOfLines={1} style={at.shrink}>{on ? name : w.label}</T>
        </View>
        <View style={[at.rule, { backgroundColor: c.second }]} />
        <IconButton name="gear-six" label={s.update ? 'Settings, update ready' : 'Settings'} dot={s.update} onPress={() => push('settings')} />
      </View>
    </Painted>
  );
}
/** What is left of the desk when a folder fills the screen. */
function Strip({ words, now, level }: { words: string; now: number; level: Level }) {
  const { mood } = useMood();
  const { margin } = useRoom();
  const name = useName();
  const s = usePick(a => ({ link: a.link, update: a.update.status === 'available' }));
  const w = wire(s.link, name, now);
  const say = s.link.kind === 'connected' ? words : w.label;
  return (
    <View style={[at.row, { paddingLeft: margin - 4, paddingRight: margin - 12 }]}>
      <Press label={`${name}, ${say}`} accessibilityHint={level ? 'Lowers the folder' : 'Opens connection details'} onPress={() => (level ? lower() : openSheet({ kind: 'link' }))} style={at.state}>
        <Mascot mood={mood} height={42} /><T weight="semi" maxFontSizeMultiplier={1.4} numberOfLines={1} style={at.shrink}>{say}</T>
      </Press>
      <IconButton name="gear-six" label={s.update ? 'Settings, update ready' : 'Settings'} dot={s.update} onPress={() => push('settings')} />
    </View>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, desk: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' }, stack: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  folder: { position: 'absolute', left: 0, top: 0 }, head: { alignSelf: 'flex-start', width: '68%' }, title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grab: { position: 'absolute', top: 8, left: '42%', width: 36, height: 4, borderRadius: 2, backgroundColor: '#18151B55' },
  scene: { position: 'absolute', left: 0, top: 0 }, short: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' }, page: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  tools: { position: 'absolute', flexDirection: 'row', alignItems: 'center' }, foot: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  top: { flexDirection: 'row', alignItems: 'center' }, word: { flex: 1, letterSpacing: -0.6 }, name: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '52%' },
  rule: { width: 1, height: 20, marginLeft: 12, opacity: 0.4 }, strip: { position: 'absolute', left: 0, right: 0, top: 0 },
  row: { flexDirection: 'row', alignItems: 'center', height: 52 }, state: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
});
