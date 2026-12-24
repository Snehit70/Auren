/** The one bar at the foot of every main page: the field, Talk, and headphones. Talk never moves. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { makeMutable, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';
import { engine, tell } from './engine';
import { Swap } from './fade';
import { touch, useGuard } from './guard';
import { Icon } from './icons';
import type { IconName } from './icons';
import { free, handsFree, LIMIT, say, send, talk, useApp, usePick, useName, write } from './store';
import { face, T, useColors, useRoom } from './theme';
import { Do, IconButton, Press, Spin } from './ui';
import { noTalk, older } from './words';

/** How far the thumb has slid while it holds Talk, and whether letting go now cancels. */
export const slide = makeMutable(0);
export const useHold = create<{ armed: boolean; down: boolean }>(() => ({ armed: false, down: false }));
const CANCEL = -72;
const LOCK = -64;
const TAP = 250;

/** Why Talk is dimmed, in the engine's own words for it. "" when it works. */
export function whyNot(s: ReturnType<typeof useApp.getState>): string {
  if (free(s)) return '';
  return s.link.kind !== 'connected' ? 'offline' : s.own ? 'mine' : 'busy';
}

/** How much of the screen the keyboard takes, over the navigation bar. */
export function useKeys(): number {
  const [h, set] = useState(0);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', e => set(Math.max(1, e.endCoordinates.height)));
    const b = Keyboard.addListener('keyboardDidHide', () => set(0));
    return () => { a.remove(); b.remove(); };
  }, []);
  return h;
}
export const useKeyboard = () => useKeys() > 0;

export function Bar() {
  const c = useColors();
  const { margin } = useRoom();
  const recording = useApp(s => !!s.talk && !s.hands.on);
  return (
    <View style={{ backgroundColor: c.paper ? undefined : c.bg }}>
      {!recording && <Above />}
      <View style={[at.bar, { paddingLeft: margin, paddingRight: margin - 6, borderTopColor: c.hair }]}>
        <View style={at.fill}>{recording ? <Hint /> : <Field />}</View>
        <TalkButton />
        {recording ? <View style={at.phones} /> : <Headphones />}
      </View>
    </View>
  );
}

/** What sits over the field: that this is an edit, or that a draft was kept. */
function Above() {
  const { margin } = useRoom();
  const s = usePick(a => ({ editing: a.editing, draft: !!a.draft.trim(), n: a.draft.length }));
  const up = useKeyboard();
  const [kept] = useState(s.draft);
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (up) setSeen(true); }, [up]);
  if (!s.draft) return null;
  if (s.n > LIMIT) return <View style={[at.above, { marginHorizontal: margin }]}><T size="second" weight="semi" color="bad" numbers>{`${(s.n - LIMIT).toLocaleString('en-US')} too many. Shorten it to send.`}</T></View>;
  if (s.editing) return (
    <View style={[at.above, { marginHorizontal: margin }]}>
      <T size="second" color="second" style={at.fill}>Editing. The first one stays in Conversation.</T>
      <Do size="second" color="text" onPress={() => { write(''); useApp.setState({ editing: false }); }}>Cancel</Do>
    </View>
  );
  if (kept && !seen) return (
    <View style={[at.above, { marginHorizontal: margin }]}>
      <Icon name="pencil-simple" size={16} /><T size="second" color="second" style={at.fill}>Draft kept</T>
      <Do size="second" color="text" onPress={() => write('')}>Clear</Do>
    </View>
  );
  return null;
}

export function usePlaceholder(): string {
  return useApp(s => {
    if (s.ask) return older(s.link) ? 'Write it, send it after the question' : 'Say what to change';
    if (s.link.kind !== 'connected') return 'Write it, send it later';
    return s.own ? 'Write the next one' : 'Type a request';
  });
}
/** Send goes to sleep, not away, while Auren is still on this phone's last request. Tapping it says so. */
function SendButton() {
  const c = useColors();
  const s = usePick(a => ({ on: !!a.draft.trim() && a.draft.trim().length <= LIMIT, wait: !!a.own && !a.ask }));
  const g = useGuard(s.wait ? 'wait' : 'send');
  return (
    <Press label="Send" off={!s.on || s.wait} {...g.press(() => tell(send()))} style={at.send}>
      <Icon name="paper-plane-right" weight={2} color={c.paper === 'now' || !c.paper ? c.accent : c.text} />
    </Press>
  );
}
function Field() {
  const c = useColors();
  const words = usePlaceholder();
  const s = usePick(a => ({ draft: a.draft, typing: a.typing, tall: a.tall, page: a.page }));
  const { height } = useRoom();
  const ref = useRef<TextInput>(null);
  const first = useRef(s.typing);
  const [rows, setRows] = useState(1);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (first.current === s.typing) return;
    first.current = s.typing;
    const t = setTimeout(() => ref.current?.focus(), 80);     // once the folder is there to type on
    return () => clearTimeout(t);
  }, [s.typing]);
  if (s.tall) return <View style={at.fill} />;
  return (
    <View style={[at.field, { borderBottomColor: focus ? c.accent : c.second, borderBottomWidth: focus ? 2.5 : 1.5 }]}>
      {!s.draft && !focus && <Icon name="keyboard" color={c.second} />}
      <TextInput ref={ref} value={s.draft} onChangeText={write} placeholder={words} placeholderTextColor={c.second} multiline selectionColor={c.accent} cursorColor={c.accent}
        accessibilityLabel={words} onFocus={() => { setFocus(true); tell(engine().typing(true)); }} onBlur={() => { setFocus(false); tell(engine().typing(false)); }} onContentSizeChange={e => setRows(Math.round(e.nativeEvent.contentSize.height / 24))}
        style={[at.input, face('regular'), { color: c.text, maxHeight: Math.max(64, height * 0.2) }]} />
      {s.draft.length > 0 && (
        <View style={at.end}>
          {(rows > 2 || s.draft.length > 240) && <IconButton name="arrows-out-simple" size={20} label="Make the field larger" onPress={() => useApp.setState({ tall: true })} />}
          <SendButton />
        </View>
      )}
    </View>
  );
}
/** The field as a whole page, for long requests. */
export function TallField() {
  const c = useColors();
  const words = usePlaceholder();
  const { margin } = useRoom();
  const draft = useApp(s => s.draft);
  const n = draft.trim().length;
  return (
    <View style={[at.fill, { paddingHorizontal: margin }]}>
      <View style={at.head}>
        <T size="second" weight="semi" numbers color={n > LIMIT ? 'bad' : 'second'} style={at.fill} accessibilityLiveRegion="polite">
          {n > LIMIT ? `${(n - LIMIT).toLocaleString('en-US')} too many. Shorten it to send.` : `${n.toLocaleString('en-US')} of ${LIMIT.toLocaleString('en-US')}`}
        </T>
        <IconButton name="arrows-in-simple" size={22} label="Make the field smaller" onPress={() => useApp.setState({ tall: false })} />
        <SendButton />
      </View>
      <TextInput autoFocus value={draft} onChangeText={write} placeholder={words} placeholderTextColor={c.second} multiline selectionColor={c.accent} cursorColor={c.accent}
        accessibilityLabel={words} style={[at.whole, face('regular'), { color: c.text }]} />
    </View>
  );
}

/** While Talk is held: what sliding does. Once it is locked: a way out. */
function Hint() {
  const c = useColors();
  const { armed } = useHold();
  const s = usePick(a => ({ locked: a.talk?.mode === 'locked', limit: a.talk?.state === 'limit', ending: a.talk?.state === 'finishing' }));
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(-48, slide.value * 0.5) }] }));
  if (s.locked || s.limit || s.ending) return (
    <Do icon="x" color="text" onPress={() => tell(engine().dropTalk('dropped'))}>{s.limit ? 'Discard' : 'Cancel'}</Do>
  );
  return (
    <Animated.View style={[at.hint, move]}>
      <Icon name="arrow-left" size={20} color={armed ? c.bad : c.second} />
      <T size="second" weight="semi" color={armed ? 'bad' : 'second'} style={at.shrink}>{armed ? 'Let go to cancel' : 'Slide left to cancel'}</T>
    </Animated.View>
  );
}

type Role = 'talk' | 'dim' | 'stop' | 'send' | 'hold' | 'wait' | 'ask' | 'hands';
const FACE: Record<Role, { icon: IconName; label: string }> = {
  talk: { icon: 'microphone', label: 'Talk' }, hold: { icon: 'microphone', label: 'Talk' }, dim: { icon: 'microphone', label: 'Talk' },
  ask: { icon: 'microphone-slash', label: 'Talk, no microphone access' }, stop: { icon: 'stop', label: 'Stop' }, send: { icon: 'paper-plane-right', label: 'Send' },
  wait: { icon: 'paper-plane-right', label: 'Finishing your words' }, hands: { icon: 'microphone', label: 'Open hands-free' },
};
/** Hold to talk, tap to talk hands off the button. It becomes Send while locked, and Stop while this phone's request runs. */
function TalkButton() {
  const c = useColors();
  const name = useName();
  const s = usePick(a => ({
    talk: a.talk?.mode, state: a.talk?.state, hands: a.hands.on, own: a.own, stopping: !!a.stopping && a.stopping.id === a.own, why: whyNot(a),
    mic: a.system.mic, blocked: a.mic !== 'ask', q: !!a.ask && older(a.link),
  }));
  const role: Role = s.hands ? 'hands' : s.state === 'finishing' ? 'wait' : s.state === 'limit' || s.talk === 'locked' ? 'send' : s.talk === 'hold' ? 'hold'
    : s.own ? 'stop' : s.why || s.q ? 'dim' : !s.mic && s.blocked ? 'ask' : 'talk';
  const guard = useGuard(role === 'hold' ? 'talk' : role);      // holding is still the same press
  const live = useRef({ role, guard, name, why: s.why, q: s.q, own: s.own });
  live.current = { role, guard, name, why: s.why, q: s.q, own: s.own };
  const t0 = useRef(0);
  const mine = useRef(false);

  const gesture = useMemo(() => {
    const reset = () => { slide.value = withTiming(0, { duration: 120 }); useHold.setState({ armed: false, down: false }); mine.current = false; };
    const plain = () => {
      const v = live.current;
      switch (v.guard.finish()) {
        case 'stop': return tell(engine().stop(v.own));
        case 'send': return tell(engine().sendTalk(false));
        case 'dim': return say(noTalk(v.q && !v.why ? 'question' : v.why, v.name));
        case 'ask': return useApp.setState({ sheet: { kind: 'mic' } });
        case 'hands': return useApp.setState({ voiceFolded: false });
      }
    };
    return Gesture.Pan().minDistance(0).shouldCancelWhenOutside(false).maxPointers(1).runOnJS(true)
      .onBegin(() => {
        const v = live.current;
        touch.talk = true;
        if (v.guard.start() !== 'talk') return;
        Keyboard.dismiss();
        mine.current = true;
        t0.current = Date.now();
        useHold.setState({ down: true, armed: false });
        tell(talk('hold').then(ok => { if (!ok) reset(); }));
      })
      .onUpdate(e => {
        if (!mine.current) return;
        slide.value = Math.min(0, e.translationX);
        const armed = e.translationX <= CANCEL;
        if (armed !== useHold.getState().armed) {
          useHold.setState({ armed });
          if (armed) tell(engine().buzz('CANCEL_ARMED'));
        }
        if (!armed && e.translationY <= LOCK) { tell(engine().lockTalk()); reset(); }
      })
      .onFinalize((_e, success) => {
        touch.talk = false;
        if (!mine.current) { if (success) plain(); return; }
        const { armed } = useHold.getState();
        const quick = Date.now() - t0.current < TAP;
        reset();
        // Android took the touch away: that is never a send.
        if (!success) return tell(engine().dropTalk('dropped'));
        tell(armed ? engine().dropTalk('dropped') : quick ? engine().lockTalk() : engine().sendTalk(false));
      });
  }, []);
  // For a screen reader there is no holding: a double tap starts it locked, and the next one sends.
  const activate = () => {
    const v = live.current;
    if (!v.guard.awake()) return;
    if (v.role === 'talk') return tell(talk('locked'));
    if (v.guard.start()) {
      if (v.role === 'stop') tell(engine().stop(v.own));
      else if (v.role === 'send') tell(engine().sendTalk(false));
      else if (v.role === 'dim') say(noTalk(v.q && !v.why ? 'question' : v.why, v.name));
      else if (v.role === 'ask') useApp.setState({ sheet: { kind: 'mic' } });
      else if (v.role === 'hands') useApp.setState({ voiceFolded: false });
    }
  };
  const off = role === 'dim' || role === 'wait' || s.stopping || (role === 'hold' && s.state === 'starting');
  const outline = role === 'dim' || role === 'ask';
  const f = FACE[role];
  return (
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="button" accessibilityLabel={s.stopping ? 'Stopping' : f.label} accessibilityState={{ disabled: role === 'dim', busy: s.stopping || role === 'wait' }}
        accessibilityHint={role === 'talk' ? 'Starts listening. Double tap again to send.' : undefined} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={activate}
        collapsable={false} style={at.talkBox}>
        <View style={[at.talk, { backgroundColor: outline ? 'transparent' : c.talk, borderColor: outline ? c.second : c.ring, borderWidth: outline ? 2 : c.paper === 'now' || !c.paper ? 0 : 2.5 }, off && at.dim]}>
          {s.stopping || role === 'wait' ? <Spin color={c.onTalk} size={24} />
            : <Swap id={f.icon} away={100} style={[StyleSheet.absoluteFill, at.mid]}><Icon name={f.icon} size={28} weight={2} color={outline ? c.text : c.onTalk} /></Swap>}
        </View>
      </View>
    </GestureDetector>
  );
}
function Headphones() {
  const c = useColors();
  const name = useName();
  const s = usePick(a => ({ on: a.hands.on, why: a.own ? '' : whyNot(a), q: !!a.ask && older(a.link) }));
  const why = s.on ? '' : s.why || (s.q ? 'question' : '');
  return (
    <Press label={s.on ? 'Hands-free is on, open it' : 'Hands-free'} off={!!why} on={s.on} style={at.phones}
      onPress={() => { if (s.on) useApp.setState({ voiceFolded: false }); else if (why) say(noTalk(why, name)); else tell(handsFree()); }}>
      <Icon name="headphones" size={28} weight={s.on ? 2 : 0} color={s.on ? c.accent : c.text} />
    </Press>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 },
  bar: { minHeight: 72, flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth * 2 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, marginBottom: 3 }, input: { flex: 1, fontSize: 17, lineHeight: 24, paddingVertical: 10, paddingHorizontal: 0, textAlignVertical: 'center' },
  end: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center' }, send: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  above: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8 }, head: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  whole: { flex: 1, fontSize: 18, lineHeight: 27, textAlignVertical: 'top', paddingTop: 4, paddingBottom: 16 },
  hint: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 },
  talkBox: { width: 56, height: 56 }, mid: { alignItems: 'center', justifyContent: 'center' }, talk: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' }, dim: { opacity: 0.45 },
  phones: { width: 48, height: 56, alignItems: 'center', justifyContent: 'center' },
});
