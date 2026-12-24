/** The app: one of the two looks, and over it whatever is open. */
import { StatusBar } from 'expo-status-bar';
import { Component, useEffect } from 'react';
import type { ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AskSheet } from './Ask';
import { DeskShell } from './DeskShell';
import { touch } from './guard';
import { Choose, Pair, suggest, Welcome } from './Pair';
import { PlainShell } from './PlainShell';
import { Settings } from './Settings';
import { Sheets } from './Sheets';
import { back, links, say, useApp, usePick } from './store';
import { Plain, T, useDark, useLook, useRoom } from './theme';
import { Button, Do } from './ui';
import { Viewer } from './Viewer';

const count = (e: GestureResponderEvent) => { touch.fingers = e.nativeEvent.touches.length; };

export default function App() {
  return (
    <GestureHandlerRootView style={at.fill}>
      <SafeAreaProvider>
        <View style={at.fill} onTouchStart={count} onTouchEnd={count} onTouchCancel={count}>
          <ReducedMotionConfig mode={ReduceMotion.System} />
          <Mend><Pages /></Mend>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Pages() {
  const c = useLook();
  const dark = useDark();
  const { fontScale } = useRoom();
  const s = usePick(a => ({ paired: !!a.paired, chosen: a.chosen, look: a.look, route: a.route, viewer: a.viewer, picture: a.inbox.items.find(i => i.id === a.viewer?.[0])?.kind === 'image', step: a.pairing?.step, pc: a.pairing?.pc, n: a.route.length }));
  const top = s.route.at(-1) ?? '';
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    const off = links();
    return () => { sub.remove(); off(); };
  }, []);
  useEffect(() => { tellSuggest(fontScale); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Paired: the line reaches the PC, and then the page it was started from is done.
  useEffect(() => {
    if (s.step !== 'done' || !s.paired) return;
    const t = setTimeout(() => {
      const a = useApp.getState();
      if (a.route.at(-1) !== 'pair:trying') return;
      useApp.setState({ route: [] });
      if (a.chosen) say(`Paired with ${a.paired?.name || 'your PC'}`);
    }, 600);
    return () => clearTimeout(t);
  }, [s.step, s.paired]);

  const trying = top === 'pair:trying';
  const first = !s.paired ? 'welcome' : !s.chosen ? 'choose' : s.look;
  const under = s.n > 0 || !!s.viewer;
  const light = top === 'pair:scan' || s.picture || (first === 'welcome' && !s.n);
  return (
    <View style={[at.fill, { backgroundColor: c.bg }]}>
      {(first !== 'companion' || under) && <StatusBar style={light || dark ? 'light' : 'dark'} />}
      <View style={at.fill} importantForAccessibility={s.n > 0 || s.viewer ? 'no-hide-descendants' : 'auto'}>
        {first === 'welcome' ? <Welcome /> : first === 'choose' && !trying ? <Choose /> : first === 'simple' ? <PlainShell /> : first === 'companion' ? <DeskShell /> : null}
      </View>
      {s.n > 0 && (
        <Animated.View key={top} entering={FadeIn.duration(140)} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
          {top.startsWith('pair:') ? <Pair page={top} /> : <Settings page={top} />}
        </Animated.View>
      )}
      {s.viewer && <Plain><Viewer ids={s.viewer} /></Plain>}
      <Sheets />
      <AskSheet />
      <Toast />
    </View>
  );
}
const tellSuggest = (scale: number) => { suggest(scale).catch(() => undefined); };

/** What just happened, for a few seconds, over the button bar. */
function Toast() {
  const toast = useApp(s => s.toast);
  return toast && <Plain><Pop key={toast.n} toast={toast} /></Plain>;
}
function Pop({ toast }: { toast: NonNullable<ReturnType<typeof useApp.getState>['toast']> }) {
  const c = useLook();
  const inset = useSafeAreaInsets();
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(140)} pointerEvents="box-none" style={[at.toast, { bottom: inset.bottom + 88 }]}>
      <View style={[at.pop, { backgroundColor: c.dark ? '#F1F4F8' : '#10151D' }]}>
        <T size="second" weight="semi" tint={c.dark ? '#10151D' : '#FFFFFF'} style={at.shrink}>{toast.text}</T>
        {toast.act && <Undo act={toast.act} dark={c.dark} />}
      </View>
    </Animated.View>
  );
}
const Undo = ({ act, dark }: { act: { label: string; run: () => void }; dark: boolean }) => (
  <T size="second" weight="bold" tint={dark ? '#1746D1' : '#8FB0FF'} accessibilityRole="button" suppressHighlighting style={at.undo}
    onPress={() => { useApp.setState({ toast: null }); act.run(); }}>{act.label}</T>
);

/** A page that breaks is drawn again without what was open. Breaking again at once leaves one plain page to start over from. */
class Mend extends Component<{ children: ReactNode }, { down: boolean }> {
  state = { down: false };
  last = 0;
  static getDerivedStateFromError() { return { down: true }; }
  componentDidCatch(e: unknown) {
    console.warn('auren', e);
    const again = Date.now() - this.last < 5000;
    this.last = Date.now();
    if (!again) this.retry();
  }
  retry = () => {
    useApp.setState({ broken: true, sheet: null, viewer: null, route: [], find: null, picked: null, tall: false });
    this.setState({ down: false });
  };
  render() { return this.state.down ? <Plain><Down again={this.retry} /></Plain> : this.props.children; }
}
function Down({ again }: { again: () => void }) {
  const c = useLook();
  return (
    <View style={[at.fill, at.down, { backgroundColor: c.bg }]}>
      <T size="title" weight="bold">Something went wrong.</T>
      <T color="second">Your draft is still here.</T>
      <Button onPress={again} style={at.again}>Try again</Button>
      <Do color="text" onPress={() => BackHandler.exitApp()}>Close Auren</Do>
    </View>
  );
}

const at = StyleSheet.create({
  fill: { flex: 1 }, shrink: { flexShrink: 1 }, toast: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  pop: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingLeft: 16, paddingRight: 16, minHeight: 48, maxWidth: 560 },
  undo: { paddingVertical: 14, paddingLeft: 12 }, down: { justifyContent: 'center', padding: 28, gap: 8 }, again: { marginTop: 20 },
});
