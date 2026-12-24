/** Android's share sheet, over the app it came from: what was shared, a note, and three things to do with it. */
import { useEffect, useState } from 'react';
import { BackHandler, Image, StyleSheet, TextInput, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useKeys } from './Bar';
import { engine, tell } from './engine';
import type { ShareState } from './engine';
import { Icon } from './icons';
import { Mascot } from './Mascot';
import { LIMIT, useApp, useMood, useName } from './store';
import { face, Plain, T, useColors } from './theme';
import { Button, Do, Hair, IconButton, Progress, Row, s as ui, SheetView, Spin } from './ui';

export default function Share() {
  const share = useApp(s => s.share);
  const keys = useKeys();
  return (
    <GestureHandlerRootView style={ui.fill}>
      <SafeAreaProvider>
        <View style={[ui.fill, { paddingBottom: keys }]}><View style={ui.fill}>{share && <Plain><Sheet key={share.kind + share.text + share.image} share={share} /></Plain>}</View></View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const close = () => tell(engine().closeShare(''));
const DONE: Record<string, string> = { ask: 'Asked Auren', clipboard: "On the PC's clipboard" };
type Act = 'ask' | 'clipboard' | 'open';

function Sheet({ share: s }: { share: ShareState }) {
  const c = useColors();
  const name = useName();
  const paired = useApp(a => !!a.paired);
  const { mood } = useMood();
  const [note, setNote] = useState('');
  const [words, setWords] = useState(s.text);
  const [trim, setTrim] = useState(false);
  const busy = s.step === 'sending' || s.step === 'unsure';
  const go = (what: string) => tell(engine().sendShare(what as Act, note, s.kind === 'image' ? '' : words));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (s.step !== 'sent') return;
    const t = setTimeout(close, s.action === 'ask' ? 2600 : 1200);     // long enough to press See reply
    return () => clearTimeout(t);
  }, [s.step, s.action]);
  const opened = s.kind === 'text' ? 'Shown on the PC' : 'Opened on the PC';

  if (!paired) return (
    <SheetView label="Share" onClose={close}>
      <T size="question" weight="bold">Pair this phone with your PC first.</T>
      <Button onPress={() => tell(engine().closeShare('pair'))} style={ui.gap24}>Pair</Button>
      <Button kind="quiet" onPress={close} style={ui.gap12}>Close</Button>
    </SheetView>
  );
  if (!s.kind) return (
    <SheetView label="Share" onClose={close}>
      <T size="question" weight="bold">Auren takes text, links and images for now.</T>
      <Button kind="quiet" onPress={close} style={ui.gap24}>Close</Button>
    </SheetView>
  );
  if (s.step === 'sent') return (
    <SheetView label="Shared" onClose={close}>
      <View style={at.done} accessibilityLiveRegion="polite"><Icon name="check-circle" weight={2} size={30} color={c.good} /><T size="question" weight="bold" style={ui.shrink}>{DONE[s.action] ?? opened}</T></View>
      {s.action === 'ask' && <Do onPress={() => tell(engine().closeShare(s.request))}>See reply</Do>}
    </SheetView>
  );
  const dead = s.step === 'failed' && (s.why === 'size' || s.why === 'read');
  const empty = s.kind !== 'image' && !words.trim();
  const long = s.kind !== 'image' && words.length > LIMIT;
  const bad = s.step !== 'failed' ? '' : {
    busy: `${name} is busy. Your note is kept.`, offline: `Can't reach ${name}. Your note is kept.`, unknown: `Can't tell whether ${name} got this. Check there before you send it again.`,
    size: s.kind === 'image' ? 'This image is over 14 MB.' : 'This is too big to send.', read: "Auren couldn't read this.", long: '', unpaired: `${name} no longer knows this phone. Pair it again in Auren.`,
  }[s.why] ?? (s.reason || "That didn't work.");
  return (
    <SheetView label={`To ${name}`} onClose={busy ? undefined : close}>
      <View style={at.top}>
        <Mascot mood={mood} height={44} />
        <T size="question" weight="bold" style={ui.fill} accessibilityRole="header">{`To ${name}`}</T>
        <IconButton name="x" label="Close" onPress={close} />
      </View>
      <View style={at.what}>
        {s.kind === 'image' ? <Image source={{ uri: s.image }} style={[at.thumb, { backgroundColor: c.quiet }]} resizeMode="cover" accessibilityLabel="The shared picture" />
          : <Icon name={s.kind === 'link' ? 'link-simple' : 'text-align-left'} color={c.second} />}
        {s.kind !== 'image' && !trim && <T size="second" color="second" numberOfLines={3} style={ui.fill}>{words}</T>}
        {s.kind === 'image' && !dead && <Note value={note} set={setNote} off={busy} />}
      </View>
      {trim && (
        <TextInput value={words} onChangeText={setWords} multiline autoFocus accessibilityLabel="Shared text" scrollEnabled selectionColor={c.accent}
          style={[at.words, face('regular'), { color: c.text, borderColor: c.hair }]} />
      )}
      {long && (
        <View style={ui.gap8}>
          <T size="second" color="warn" weight="semi" numbers>{`Ask and Open take up to 4,000 characters. This has ${words.length.toLocaleString('en-US')}.`}</T>
          {!trim && <Do color="text" icon="pencil-simple" onPress={() => setTrim(true)}>Trim it</Do>}
        </View>
      )}
      {s.kind !== 'image' && !dead && <Note value={note} set={setNote} off={busy} />}
      {!!bad && <T weight="semi" color="bad" style={ui.gap12} accessibilityLiveRegion="assertive">{bad}</T>}
      {busy ? (
        <View style={ui.gap16} accessibilityLiveRegion="polite">
          <View style={at.done}><Spin /><T weight="semi" style={ui.fill} numbers>{s.step === 'unsure' ? `Checking whether ${name} got this` : s.kind === 'image' && s.percent ? `Sending, ${s.percent}%` : 'Sending'}</T></View>
          {s.kind === 'image' && <Progress done={s.percent} total={100} label="Sending" />}
          <Button kind="quiet" onPress={() => tell(engine().cancelShare())} style={ui.gap16}>Cancel</Button>
        </View>
      ) : dead ? <Button kind="quiet" onPress={close} style={ui.gap24}>Close</Button> : s.step === 'failed' && s.why === 'unpaired' ? (
        <Button onPress={() => tell(engine().closeShare('pair'))} style={ui.gap24}>Pair again</Button>
      ) : s.step === 'failed' && s.why !== 'long' ? (
        <>
          <Button icon="arrows-clockwise" onPress={() => go(s.action)} style={ui.gap24}>Try again</Button>
          <Button kind="quiet" onPress={() => tell(engine().cancelShare())} style={ui.gap12}>Do something else</Button>
        </>
      ) : empty ? null : (
        <View style={ui.gap12}>
          {!long && <><Row title="Ask Auren" color="accent" onPress={() => go('ask')} right={<Icon name="arrow-right" color={c.accent} />} /><Hair /></>}
          <Row title="Put on the PC's clipboard" onPress={() => go('clipboard')} />
          {!long && <><Hair /><Row title={s.kind === 'text' ? 'Show on the PC' : 'Open on the PC'} onPress={() => go('open')} /></>}
        </View>
      )}
    </SheetView>
  );
}
function Note({ value, set, off }: { value: string; set: (t: string) => void; off: boolean }) {
  const c = useColors();
  return (
    <TextInput value={value} onChangeText={set} editable={!off} placeholder="Add a note for Auren" placeholderTextColor={c.second} accessibilityLabel="Add a note for Auren" maxLength={LIMIT}
      multiline selectionColor={c.accent} cursorColor={c.accent} style={[at.note, face('regular'), { color: c.text, borderBottomColor: c.second }]} />
  );
}

const at = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: -12 }, what: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 }, done: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 72, height: 72, borderRadius: 10 }, note: { flex: 1, fontSize: 17, lineHeight: 24, minHeight: 48, maxHeight: 130, borderBottomWidth: 1.5, paddingVertical: 10, paddingHorizontal: 0 },
  words: { fontSize: 15, lineHeight: 21, maxHeight: 200, borderWidth: 1.5, borderRadius: 10, padding: 12, marginTop: 12, textAlignVertical: 'top' },
});
