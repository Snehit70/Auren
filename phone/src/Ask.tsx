/** Auren is asking. Only a fresh press on Yes, after the whole text could be read, ever approves. */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { engine, tell } from './engine';
import type { Ask, Question } from './engine';
import { DEAF, untouched } from './guard';
import { Icon } from './icons';
import { Mascot } from './Mascot';
import { act, focus, say, show, useApp, useNow, usePick } from './store';
import { Paper, T, useColors, useRoom } from './theme';
import { Button, Do, Hair, Press, SheetView, Spin } from './ui';
import { Controls } from './Voice';
import { left, note, older, plural, recipient, SAFETY } from './words';

type Over = { ask: Ask; how: string; line: string };
/**
 * Shows the open question, and stays with how it ended when that wasn't this phone's doing. It waits behind a
 * recording that is still open. In hands-free the microphone is paused instead.
 */
export function AskSheet() {
  const s = usePick(a => ({ ask: a.ask, up: !!a.ask && !a.ask.aside && (!a.talk || a.hands.on), look: a.look }));
  const last = useRef<Ask | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  useEffect(() => {
    const was = last.current;
    last.current = s.up ? s.ask : s.ask ? null : last.current;
    if (s.ask) return setOver(null);
    last.current = null;
    if (!was || was.answering) return;
    // The reason arrives with the request's line, sometimes a moment after the question goes.
    const t = setTimeout(() => {
      const { lines } = useApp.getState();
      const l = Object.values(lines).find(x => x.asks.some(q => q.ask === was.ask));
      const end = l?.asks.find(q => q.ask === was.ask);
      const how = end?.how ?? (was.until !== null && was.until <= Date.now() + 1500 ? 'late' : '');
      const said = how === 'yes' || how === 'no';
      if (said && (!end?.by || end.by === 'me')) return;
      setOver({ ask: was, how: said ? end!.by! : how, line: l?.id ?? '' });
    }, 250);
    return () => clearTimeout(t);
  }, [s.ask, s.up]);
  const ask = s.up ? s.ask : over?.ask;
  if (!ask) return null;
  const body = over && !s.up ? <Closed over={over} onClose={() => setOver(null)} /> : <Sheet ask={ask} />;
  return s.look === 'companion' ? <Paper of="now">{body}</Paper> : body;
}

function Sheet({ ask }: { ask: Ask }) {
  const c = useColors();
  const still = useReducedMotion();
  const s = usePick(a => ({ pc: a.paired?.name || 'your PC', link: a.link, safety: a.pc.safety, hands: a.hands.on, simple: a.look === 'simple' }));
  const { height, large } = useRoom();
  const on = s.link.kind === 'connected';
  const old = older(s.link);
  const now = useNow(500);
  const time = left(ask, now, old);
  const n = ask.questions.length;

  // Everything that keeps Yes asleep starts again when what is asked changes.
  const what = `${ask.ask}\n${JSON.stringify(ask.questions)}\n${ask.complete}`;
  const [seen, setSeen] = useState(what);
  const [changed, setChanged] = useState(false);
  const [read, setRead] = useState(false);
  const [awake, setAwake] = useState(false);
  const [settled, setSettled] = useState(false);
  const from = useRef(Date.now());
  const down = useRef('');
  const box = useRef({ view: 0, all: 0, y: 0 });
  const scroll = useRef<ScrollView>(null);
  if (seen !== what) {
    setSeen(what);
    setChanged(true);
    setRead(false);
    setAwake(false);
    from.current = Date.now();
    down.current = '';
    box.current = { view: 0, all: 0, y: 0 };
  }
  const status = ask.answering?.status;
  useEffect(() => { setAwake(false); down.current = ''; }, [status, on]);
  useEffect(() => {
    if (!settled || awake) return;
    let calm = 0;
    const t = setInterval(() => {
      calm = untouched() ? calm + 50 : 0;
      if (calm >= DEAF) setAwake(true);
    }, 50);
    return () => clearInterval(t);
  }, [settled, awake, seen]);
  const measure = () => { const b = box.current; if (b.view > 0 && b.all > 0 && b.y + b.view >= b.all - 12) setRead(true); };

  const sending = status === 'sending';
  const waited = ask.answering ? (now - ask.answering.at) / 1000 : 0;
  const ready = awake && on && !sending && !time.over;
  const answer = (yes: boolean) => ({
    onPressIn: () => { down.current = ready && (!yes || read) ? `${what}${yes}` : ''; },
    onPress: () => {
      // The press has to have begun on this same question, with the button awake.
      if (down.current !== `${what}${yes}` || !ready) return;
      down.current = '';
      tell(engine().answer(ask.ask, yes).then(r => {
        if (r === 'closed') say(note('closed', '', ''));
        else if (r === 'offline') say(`Lost ${s.pc}. You can't answer until it's back.`);
      }));
    },
  });
  // A screen reader's double tap has no finger resting on the button before it.
  const tap = (yes: boolean) => () => { down.current = ready && (!yes || read) ? `${what}${yes}` : ''; answer(yes).onPress(); };
  const beat = useSharedValue(1);
  const mark = ask.until === null ? 0 : Math.ceil((ask.until - now) / 1000);
  useEffect(() => { if (!still && (mark === 60 || mark === 15)) beat.value = withSequence(withTiming(1.12, { duration: 160 }), withTiming(1, { duration: 240 })); }, [mark, still, beat]);
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));
  const part = ask.until === null ? 0 : Math.max(0, Math.min(1, (ask.until - now) / Math.max(1, ask.until - from.current)));
  const both = { backgroundColor: c.quiet };
  const label = (yes: boolean) => (n > 1 ? (yes ? `Yes to all ${n}` : 'No to all') : yes ? 'Yes' : 'No');
  const chosen = ask.answering?.yes;
  const face = (yes: boolean) => (
    <Press key={String(yes)} label={label(yes)} off={!ready || (yes && !read)} {...answer(yes)} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={tap(yes)}
      accessibilityHint={yes && !read ? 'Read to the end first' : undefined} style={[at.answer, both]}>
      {sending && chosen === yes ? <Spin color={c.text} /> : <T size="question" weight="bold" center>{label(yes)}</T>}
    </Press>
  );
  return (
    <SheetView label="Auren is asking" plain={s.simple} scroll={false} onSettled={() => setSettled(true)}>
      <View style={at.head}>
        {s.simple && !large && <Mascot mood="asking" height={52} />}
        <T size="title" weight="bold" style={at.fill} accessibilityRole="header">{n > 1 ? `${n} things, one answer` : 'Auren is asking'}</T>
        <Animated.View style={pulse}><T size="row" weight="semi" numbers color={time.low || time.over ? 'warn' : 'second'}>{time.text}</T></Animated.View>
      </View>
      {ask.until !== null && !old && <View style={[at.bar, { backgroundColor: c.hair }]}><View style={[at.part, { width: `${part * 100}%`, backgroundColor: time.low ? c.warn : c.second }]} /></View>}
      {/* A new one for each question: it starts at the top, and is always measured again. */}
      <ScrollView key={seen} ref={scroll} style={[at.shrink, { maxHeight: height * 0.46 }]} contentContainerStyle={at.body} scrollEventThrottle={50}
        onLayout={e => { box.current.view = e.nativeEvent.layout.height; measure(); }} onContentSizeChange={(_w, h) => { box.current.all = h; measure(); }}
        onScroll={e => { box.current.y = e.nativeEvent.contentOffset.y; measure(); }}>
        {changed && <T size="second" weight="semi" color="warn">The question changed. Read it again.</T>}
        {ask.questions.map((q, i) => <Asked key={i} q={q} n={n > 1 ? i + 1 : 0} />)}
        <T size="second" color="second">{[`On ${s.pc}`, SAFETY[s.safety]?.name].filter(Boolean).join(', ')}</T>
        {n > 1 && <T size="second" color="second">If one fails, the rest are dropped.</T>}
      </ScrollView>
      {!read && ask.complete && (
        <Press label="More below, scroll down" onPress={() => { const b = box.current; scroll.current?.scrollTo({ y: b.y + b.view * 0.8, animated: true }); }} style={at.below}>
          <T size="second" weight="semi">More below</T><Icon name="arrow-down" size={18} />
        </Press>
      )}
      <Hair />
      <View accessibilityLiveRegion="polite">
        {!on ? (
          <View style={at.line}>
            <T size="second" weight="semi" color="warn" style={at.fill}>{time.over ? 'Time ran out while disconnected.' : `Lost ${s.pc}. You can't answer until it's back.`}</T>
            <Do size="second" onPress={() => tell(engine().retry())}>Try now</Do>
          </View>
        ) : sending ? (
          <T size="second" weight="semi" color={waited >= 5 ? 'warn' : 'second'} style={at.note}>
            {waited >= 15 ? `We couldn't confirm your answer. Check ${s.pc}.` : waited >= 5 ? 'Not confirmed yet.' : `Sending your ${chosen ? 'yes' : 'no'}`}
          </T>
        ) : status === 'busy' ? <T size="second" weight="semi" color="warn" style={at.note}>Auren is busy. Your answer didn't go through.</T>
          : time.low ? <T size="second" weight="semi" color="warn" style={at.note}>If it runs out, this won't be done.</T> : null}
        {!ask.complete && <T size="second" weight="semi" style={at.note}>Your PC didn't send the full message. Read it on your PC, or update Auren there.</T>}
        {ask.carries > 0 && ask.complete && !old && <T size="second" color="second" style={at.note}>Yes also covers the same kind of action during this task, for up to five minutes.</T>}
      </View>
      {sending && waited >= 15 ? (
        <View style={at.two}>
          <Button kind="quiet" style={at.half} onPress={() => tell(engine().checkAnswer())}>Check again</Button>
          <Button kind="quiet" style={at.half} onPress={() => tell(engine().later(ask.ask, true))}>Close</Button>
        </View>
      ) : (
        <View style={[at.two, large && at.stack]}>{face(false)}{ask.complete && face(true)}</View>
      )}
      {/* The room under the buttons is part of the design: Yes stays 72 dp clear of where Talk was. */}
      {s.hands ? <Controls small /> : (
        <View style={at.foot}>
          {!sending && !old && <Do color="text" icon="pencil-simple" onPress={() => { tell(engine().later(ask.ask, true)); show('now'); focus(); }}>Say what to change</Do>}
          <Do color="text" icon="caret-down" onPress={() => tell(engine().later(ask.ask, true))}>Later</Do>
        </View>
      )}
      {s.hands && <Do color="text" icon="caret-down" onPress={() => tell(engine().later(ask.ask, true))}>Later</Do>}
    </SheetView>
  );
}
function Asked({ q, n }: { q: Question; n: number }) {
  const c = useColors();
  const to = recipient(q);
  const said = q.to && q.question.toLowerCase().includes(q.to.toLowerCase());
  return (
    <View>
      <T size="question" weight="semi">{n ? `${n}. ${q.question}` : q.question}</T>
      {!!to && !said && <T weight="semi" color="second" style={at.to}>{to}</T>}
      {!!q.text && <View style={[at.quote, { borderLeftColor: c.accent }]}><T selectable>{q.text}</T></View>}
    </View>
  );
}
function Closed({ over, onClose }: { over: Over; onClose: () => void }) {
  const line = useApp(s => s.lines[over.line]);
  const simple = useApp(s => s.look === 'simple');
  const words = over.how === 'late' ? ["Time ran out. This wasn't done.", line?.steps.length ? 'Earlier steps stay done.' : '']
    : over.how === 'gone' ? ['That question was closed on your PC.', 'Check there to see if it was done.'] : [/phone/i.test(over.how) ? 'Answered on another phone.' : over.how ? 'Answered at the desk.' : "That question isn't open any more.", ''];
  return (
    <SheetView label={words[0]} plain={simple} onClose={onClose}>
      <T size="title" weight="bold" color={over.how === 'late' ? 'warn' : 'text'}>{words[0]}</T>
      {!!words[1] && <T color="second">{words[1]}</T>}
      <View style={at.old}>{over.ask.questions.map((q, i) => <Asked key={i} q={q} n={over.ask.questions.length > 1 ? i + 1 : 0} />)}</View>
      <View style={at.two}>
        <Button kind="quiet" style={at.half} onPress={onClose}>Close</Button>
        {over.how === 'late' && line && <Button kind="quiet" style={at.half} onPress={() => { onClose(); act(line, 'reask'); }}>Ask again</Button>}
      </View>
    </SheetView>
  );
}

/** A question put off, over the button bar. */
export function AskBar() {
  const c = useColors();
  const { margin } = useRoom();
  const s = usePick(a => ({ ask: a.ask, old: older(a.link) }));
  const now = useNow(1000, !!s.ask?.aside);
  if (!s.ask?.aside) return null;
  const ask = s.ask;
  const t = left(ask, now, s.old);
  const words = `Question waiting${ask.until === null ? '' : `, ${t.text.replace(' left', '')}`}`;
  return (
    <Press label={`${words}, ${plural(ask.questions.length, 'question')}, open it`} onPress={() => tell(engine().later(ask.ask, false))}
      style={[at.waiting, { paddingHorizontal: margin, borderTopColor: c.hair }]}>
      <Icon name="question" weight={2} color={t.low ? c.warn : c.accent} />
      <T weight="semi" numbers color={t.low ? 'warn' : 'text'} style={at.fill}>{words}</T><Icon name="caret-up" size={20} />
    </Press>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  bar: { height: 3, borderRadius: 2, marginTop: 8, overflow: 'hidden' }, part: { height: 3, borderRadius: 2 },
  body: { paddingTop: 16, paddingBottom: 16, gap: 14 }, to: { marginTop: 4 }, quote: { borderLeftWidth: 3, paddingLeft: 14, marginTop: 12, paddingVertical: 2 },
  below: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6 }, line: { flexDirection: 'row', alignItems: 'center', gap: 12 }, note: { marginTop: 10 },
  two: { flexDirection: 'row', gap: 12, marginTop: 14 }, stack: { flexDirection: 'column' }, half: { flex: 1 },
  answer: { flexGrow: 1, flexBasis: 0, minHeight: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 12 },
  foot: { marginTop: 16, minHeight: 112 }, old: { opacity: 0.6, marginTop: 16, gap: 14 },
  waiting: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth * 2 },
});
