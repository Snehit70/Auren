/** From an unpaired phone to the first request: what Auren is, the code, the camera, and which look you want. */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedProps, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Desk } from './Desk';
import { engine, tell } from './engine';
import { Icon } from './icons';
import { Mascot } from './Mascot';
import { Looks, PageView, VoiceModel } from './Settings';
import { Command } from './Sheets';
import { back, begin, offer, openSheet, pop, push, say, setLook, useApp, useName, useNow, usePick } from './store';
import { COLORS, face, Painted, Plain, T, useColors, useLook, useRoom } from './theme';
import { Button, Do, Hair, IconButton, Row, s as ui, Toggle } from './ui';

const HOME = 'https://github.com/kvm404/Auren';
const Share = () => <Do icon="share-network" onPress={() => tell(engine().shareText(`${HOME}#install`))}>Send the install link to my PC</Do>;

/** P1. The desk at dusk, before it is yours. */
export function Welcome() {
  const { height, width, margin, wide } = useRoom();
  const inset = useSafeAreaInsets();
  const c = COLORS.companion.dark;
  const w = wide ? width * 0.45 : width;
  const words = (
    <View style={[at.words, { paddingHorizontal: margin + 4, paddingBottom: inset.bottom + 20 }, wide && at.beside]}>
      <T size="folder" weight="bold" accessibilityRole="header">Your PC, from your phone.</T>
      <T color="second" style={ui.gap8}>Talk or type to Auren on your PC. It connects directly, with no account.</T>
      <Button onPress={() => push('pair:show')} style={ui.gap24}>Pair with my PC</Button>
      <Button kind="quiet" onPress={() => push('pair:none')} style={at.next}>I don't have Auren on my PC</Button>
    </View>
  );
  return (
    <Painted with={c}>
      <View style={[at.fill, { backgroundColor: '#051B2A' }, wide && at.row]}>
        <View style={{ width: w, height: wide ? height : undefined, flex: wide ? undefined : 1, overflow: 'hidden', justifyContent: 'flex-end' }}>
          <View style={[at.scene, { marginTop: inset.top }]}><Desk width={w} dark mood="idle" above /></View>
        </View>
        {words}
      </View>
    </Painted>
  );
}

export function Pair({ page }: { page: string }) {
  return <Plain>{page === 'pair:scan' ? <Scan /> : page === 'pair:paste' ? <Paste /> : page === 'pair:trying' ? <Trying /> : page === 'pair:none' ? <None /> : <ShowCode />}</Plain>;
}

/** P2. Where the code is on each kind of PC. */
function ShowCode() {
  return (
    <PageView title="Pair with your PC" foot={<><Button icon="qr-code" onPress={() => push('pair:scan')}>Scan code</Button><Button kind="quiet" onPress={() => push('pair:paste')} style={at.next}>Paste code</Button></>}>
      <T size="title" weight="bold" style={at.lead}>Show the pairing code on your PC.</T>
      <Row icon="app-window" title="Omarchy" more="Auren in the bar, Phone, Pair a phone." /><Hair />
      <Row icon="desktop-tower" title="Mac" more="Auren in the menu bar, Phone…" /><Hair />
      <Row icon="terminal-window" title="Any terminal" more="auren phone pair" /><Hair />
      <T color="second" style={ui.gap16}>No Auren there yet?</T>
      <Share />
    </PageView>
  );
}
/** P12. */
function None() {
  return (
    <PageView title="Auren on your PC" foot={<Button onPress={() => push('pair:show')}>I've done this</Button>}>
      <T size="title" weight="bold" style={at.lead}>Install Auren on your PC first.</T>
      <T color="second">It runs on Omarchy and on Apple Silicon Macs. It needs Claude Code or Codex. Voice also needs an AssemblyAI key.</T>
      <Share />
    </PageView>
  );
}

const WRONG = { no: "That isn't an Auren code.", new: 'This code needs a newer app.' };
/** P3 and P4. The camera reads one kind of code, and no picture is kept. */
function Scan() {
  const c = useColors();
  const [may, ask, look] = useCameraPermissions();
  const allowed = useApp(s => s.system.camera);
  useEffect(() => { tell(look()); }, [allowed, look]);     // it may have been allowed in Android's settings
  const [torch, setTorch] = useState(false);
  const [bad, setBad] = useState('');
  const [broken, setBroken] = useState(false);
  const [slow, setSlow] = useState(false);
  const [box, setBox] = useState(260);
  const busy = useRef(false);
  const covered = useApp(s => !!s.sheet);
  const inset = useSafeAreaInsets();
  const paste = () => push('pair:paste');
  const open = !!may?.granted;
  useEffect(() => { if (!open) return; const t = setTimeout(() => setSlow(true), 12_000); return () => clearTimeout(t); }, [open]);
  if (!may) return <View style={[at.fill, { backgroundColor: '#000000' }]} />;
  if (!open || broken) {
    const blocked = !may.canAskAgain;
    const refused = may.status === 'denied';
    const words = broken ? "The camera isn't working. Paste the code instead." : blocked ? 'Android is blocking the camera for Auren.' : refused ? 'No camera access. You can paste the code instead.' : 'The camera reads the code on your PC.';
    return (
      <PageView title="Scan code" foot={
        broken ? <Button onPress={paste}>Paste code</Button> : (
          <>
            <Button icon={blocked ? 'arrow-square-out' : undefined} onPress={() => { if (blocked) tell(engine().settings('app')); else tell(ask()); }}>{blocked ? 'Open Android settings' : refused ? 'Ask again' : 'Allow camera'}</Button>
            <Button kind="quiet" onPress={paste} style={at.next}>{refused || blocked ? 'Paste code' : 'Paste instead'}</Button>
          </>
        )}>
        <T size="title" weight="bold" style={at.lead}>{words}</T>
        {!broken && !refused && !blocked && <T color="second">No picture is saved.</T>}
      </PageView>
    );
  }
  const seen = async (text: string) => {
    if (busy.current || covered) return;
    busy.current = true;
    const why = await offer(text);
    if (why) {
      setBad(why === 'new' ? WRONG.new : WRONG.no);
      setTimeout(() => { busy.current = false; }, 1500);
      setTimeout(() => setBad(''), 4000);
    } else setTimeout(() => { busy.current = false; }, 2000);
  };
  return (
    <Painted with={COLORS.simple.dark}>
      <View style={[at.fill, { backgroundColor: '#000000' }]} accessibilityViewIsModal onLayout={e => setBox(Math.min(300, e.nativeEvent.layout.width * 0.7, e.nativeEvent.layout.height * 0.46))}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} active={!covered} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onMountError={() => setBroken(true)}
          onBarcodeScanned={r => tell(seen(r.data))} />
        <View style={[at.scanTop, { paddingTop: inset.top + 4 }]}>
          <IconButton name="arrow-left" label="Back" color="#FFFFFF" onPress={pop} /><View style={at.fill} />
          <IconButton name="flashlight" label={torch ? 'Turn the light off' : 'Turn the light on'} on={torch} weight={torch ? 2 : 0} color="#FFFFFF" onPress={() => setTorch(!torch)} />
        </View>
        <View style={at.aim} pointerEvents="none">
          <Svg width={box} height={box} viewBox="0 0 100 100"><Path d="M2 24V10Q2 2 10 2H24M76 2H90Q98 2 98 10V24M98 76V90Q98 98 90 98H76M24 98H10Q2 98 2 90V76" fill="none" stroke={bad ? c.bad : '#FFFFFF'} strokeWidth={2} strokeLinecap="round" /></Svg>
        </View>
        <View style={[at.scanFoot, { paddingBottom: inset.bottom + 16 }]}>
          <T size="question" weight="semi" center tint="#FFFFFF" accessibilityLiveRegion="polite">{bad || (slow ? 'Move closer, or make the code bigger.' : 'Point at the code on your PC.')}</T>
          {bad === WRONG.new && <Do onPress={() => push('about')}>Check for updates</Do>}
          <Button kind="quiet" onPress={paste} style={at.paste}>Paste code</Button>
        </View>
      </View>
    </Painted>
  );
}
/** P5. The clipboard is only read when Paste is pressed. */
function Paste() {
  const c = useColors();
  const [text, setText] = useState('');
  const [bad, setBad] = useState('');
  const go = async () => {
    const why = await offer(text.trim());
    if (why) setBad(why === 'new' ? WRONG.new : "That isn't a pairing link. It starts with auren://");
  };
  return (
    <PageView title="Paste code">
      <T size="title" weight="bold" style={at.lead}>Paste the pairing link.</T>
      <T color="second">It's under the code on your PC.</T>
      <TextInput autoFocus value={text} onChangeText={t => { setText(t); setBad(''); }} placeholder="auren://pair…" placeholderTextColor={c.second} autoCapitalize="none" autoCorrect={false} multiline
        accessibilityLabel="Pairing link" selectionColor={c.accent} style={[at.field, face('regular'), { color: c.text, borderBottomColor: bad ? c.bad : c.text }]} />
      {!!bad && <T size="second" color="bad" style={ui.gap8} accessibilityLiveRegion="assertive">{bad}</T>}
      <Do icon="clipboard" onPress={() => tell(engine().paste().then(t => { if (t) { setText(t); setBad(''); } else say('Nothing copied on this phone.'); }))}>Paste</Do>
      <Button off={!text.trim()} onPress={() => tell(go())} style={ui.gap24}>Pair</Button>
    </PageView>
  );
}

const Dash = Animated.createAnimatedComponent(Path);
/** The phone at one end and the PC at the other. The line grows as far as pairing got, and breaks where it stopped. */
function Wire({ part, broken, moving }: { part: number; broken: boolean; moving: boolean }) {
  const c = useColors();
  const still = useReducedMotion();
  const x = useSharedValue(0);
  const flow = useSharedValue(0);
  useEffect(() => { x.value = still ? part : withTiming(part, { duration: 500, easing: Easing.out(Easing.cubic) }); }, [part, still, x]);
  useEffect(() => {
    if (moving && !still) flow.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
    return () => cancelAnimation(flow);
  }, [moving, still, flow]);
  const grown = useAnimatedProps(() => ({ d: `M4 20H${4 + 192 * x.value}`, opacity: 1 - flow.value * 0.35 }));
  const end = 4 + 192 * part;
  return (
    <View style={at.wire} accessible={false} importantForAccessibility="no-hide-descendants">
      <Icon name="device-mobile" size={44} />
      <Svg style={at.fill} height={40} viewBox="0 0 200 40" preserveAspectRatio="none">
        <Path d="M4 20H196" stroke={c.hair} strokeWidth={4} strokeLinecap="round" />
        <Dash animatedProps={grown} stroke={broken ? c.bad : c.accent} strokeWidth={4} strokeLinecap="round" />
        {broken && <Path d={`M${end - 4} 10L${end + 6} 30`} stroke={c.bad} strokeWidth={4} strokeLinecap="round" />}
      </Svg>
      <Icon name="desktop-tower" size={44} color={part === 1 && !broken ? c.text : c.second} />
    </View>
  );
}
/** P6 to P9. */
function Trying() {
  const s = usePick(a => ({ p: a.pairing, ts: a.system.tailscale, nb: a.system.netbird }));
  const p = s.p;
  const now = useNow(1000, !!p?.until);
  const pc = p?.pc || 'your PC';
  const quit = () => { back(); };
  const again = () => { tell(engine().cancelPairing()); useApp.setState(a => ({ route: [...a.route.filter(r => !/^pair:(trying|scan|paste)/.test(r)), 'pair:scan'] })); };
  if (!p || p.step !== 'failed') {
    const step = p?.step ?? 'looking';
    const words = step === 'looking' ? `Looking for ${pc}` : step === 'checking' ? "Making sure it's your PC" : 'Pairing';
    return (
      <PageView title="Pairing" onBack={quit} foot={<Button kind="quiet" onPress={quit}>Cancel</Button>}>
        <Wire part={step === 'looking' ? 0.3 : step === 'checking' ? 0.62 : 0.88} broken={false} moving />
        {step !== 'looking' && <T color="second" center>{`Found ${pc}`}</T>}
        <T size="title" weight="bold" center accessibilityLiveRegion="polite" style={ui.gap4}>{words}</T>
      </PageView>
    );
  }
  const wait = Math.max(0, Math.ceil((p.until - now) / 1000));
  const why = {
    used: ['That code no longer works.', 'Codes work once, for 5 minutes.'], cancelled: ['Too many wrong codes.', 'Show a new one on the PC.'],
    tries: ['Too many tries.', wait > 0 ? `Try again in ${wait > 59 ? '1 minute' : `${wait} s`}.` : 'You can try again now.'],
    reach: [`Can't reach ${pc}.`, "Be on the same Wi-Fi, or turn on Tailscale or NetBird on both. The PC's firewall may also block port 8735."],
    refused: [`Auren isn't answering on ${pc}.`, "Make sure Auren is running and phone access is on. The PC's firewall may also block port 8735."],
    identity: ["We couldn't make sure this is your PC, so nothing was sent.", 'Show a new code on the PC and scan that.'],
  }[p.why] ?? ["Couldn't pair.", p.text || 'Show a new code on the PC and try again.'];
  const reach = p.why === 'reach' || p.why === 'refused';
  return (
    <PageView title="Pairing" onBack={quit} foot={
      <>
        {reach ? <Button icon="arrows-clockwise" onPress={() => tell(engine().pair(''))}>Try again</Button>
          : <Button icon="qr-code" off={p.why === 'tries' && wait > 0} onPress={again}>{p.why === 'identity' ? 'Scan again' : p.why === 'tries' ? 'Try again' : 'Scan a new code'}</Button>}
        <Button kind="quiet" onPress={quit} style={at.next}>Back</Button>
      </>}>
      <Wire part={reach ? 0.3 : p.why === 'identity' ? 0.62 : 0.8} broken moving={false} />
      <View accessibilityLiveRegion="polite"><T size="title" weight="bold">{why[0]}</T><T color="second" style={ui.gap8}>{why[1]}</T></View>
      {reach && s.ts && <Do icon="arrow-square-out" onPress={() => tell(engine().openApp('com.tailscale.ipn'))}>Open Tailscale</Do>}
      {reach && s.nb && <Do icon="arrow-square-out" onPress={() => tell(engine().openApp('io.netbird.client'))}>Open NetBird</Do>}
      {reach && <><T color="second" style={ui.gap16}>To see what's wrong, run this on the PC:</T><Command text="auren doctor" /></>}
      {p.why === 'identity' && <Do icon="lock-simple" onPress={() => openSheet({ kind: 'cert' })}>See details</Do>}
    </PageView>
  );
}

/** P10. The only choice Auren asks for, made by looking at both. */
export function Choose() { return <Plain><Choice /></Plain>; }
function Choice() {
  const name = useName();
  const c = useLook();
  const inset = useSafeAreaInsets();
  const { margin } = useRoom();
  const s = usePick(a => ({ look: a.look, first: !!a.pairing?.first, aloud: a.prefs.readAloud, can: a.voice.status !== 'unsupported', have: a.voice.status === 'ready' }));
  return (
    <View style={[at.fill, { backgroundColor: c.bg, paddingTop: inset.top }]}>
      <Animated.ScrollView contentContainerStyle={[at.choose, { paddingHorizontal: margin }]}>
        <View style={at.paired}><Icon name="check-circle" weight={2} size={28} color={c.good} /><T size="title" weight="bold" style={ui.shrink} accessibilityRole="header">{`Paired with ${name}.`}</T></View>
        {s.first && <T size="second" color="second" style={ui.gap4}>{`Pairing also started a fresh conversation on ${name}.`}</T>}
        <T color="second" style={ui.gap12}>How should Auren look?</T>
        <Looks on={s.look} pick={setLook} />
        <Row title="Read replies aloud" more={s.can && !s.have ? 'The voice is a 66 MB download.' : undefined}
          right={<Toggle label="Read replies aloud" on={s.aloud} onChange={on => { tell(engine().prefer('readAloud', on)); if (on && s.can && !s.have) tell(engine().voices('get')); }} />} />
        {s.aloud && s.can && !s.have && <VoiceModel />}
      </Animated.ScrollView>
      <View style={{ paddingHorizontal: margin, paddingTop: 8, paddingBottom: inset.bottom + 12 }}><Button onPress={begin}>Start</Button></View>
    </View>
  );
}
/** Simple is the first suggestion for a screen reader or very large text; everyone else sees the desk. */
export async function suggest(fontScale: number) {
  const reader = await AccessibilityInfo.isScreenReaderEnabled();
  if (!useApp.getState().chosen && (reader || fontScale >= 1.5)) setLook('simple');
}

const at = StyleSheet.create({
  fill: { flex: 1 }, row: { flexDirection: 'row' }, words: { paddingTop: 20 }, beside: { flex: 1, justifyContent: 'center' }, next: { marginTop: 10 }, lead: { marginTop: 8, marginBottom: 12 },
  scene: { flex: 1, justifyContent: 'flex-start' }, scanTop: { flexDirection: 'row', paddingHorizontal: 8 }, aim: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scanFoot: { paddingHorizontal: 24, paddingTop: 20, alignItems: 'center', gap: 16, backgroundColor: '#000000B0' }, paste: { alignSelf: 'stretch', maxWidth: 420 },
  field: { fontSize: 17, minHeight: 96, textAlignVertical: 'top', borderBottomWidth: 2, marginTop: 16, paddingVertical: 10 },
  wire: { flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 36, maxWidth: 420, alignSelf: 'center', width: '100%' },
  choose: { paddingTop: 20, paddingBottom: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }, paired: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
