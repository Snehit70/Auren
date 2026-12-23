import { useEffect, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFonts } from 'expo-font';
import { Feather } from '@expo/vector-icons';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, useReducedMotion } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { useDesk, type Folder } from './store';
import { Button, cream, Icon, ink, paper, red, tap, Track, ui } from './ui';
import { Chat, Inbox, Now } from './Content';
import { Sheets } from './Sheets';
import { Scene } from './Picture';

const order: Folder[] = ['inbox', 'chat', 'now'];
const names = {inbox: 'Inbox', chat: 'Conversations', now: 'Now'};
const spring = { damping: 24, stiffness: 240, mass: .9 };

function FolderPaper({tab, top, header, expanded, onOpen, onClose, children}: {
  tab: Folder; top: number; header: number; expanded: boolean;
  onOpen: () => void; onClose: () => void; children: React.ReactNode;
}) {
  const unread = useDesk(s => s.unread);
  const y = useSharedValue(top);
  const reduce = useReducedMotion();
  useEffect(() => { y.value = reduce ? top : withSpring(top, spring); }, [top, reduce, y]);
  const style = useAnimatedStyle(() => ({top: y.value}));
  const pan = Gesture.Pan().runOnJS(true).activeOffsetY([-7,7])
    .onUpdate(e => {y.value = Math.max(0, top + Math.max(-150, Math.min(160, e.translationY)));})
    .onEnd(e => {
      if (e.translationY > 42 || e.velocityY > 550) onClose();
      else if (e.translationY < -32 || e.velocityY < -500) onOpen();
    })
    .onFinalize(() => { y.value = reduce ? top : withSpring(top, spring); });
  const backgroundColor = paper[tab];
  return <Animated.View style={[styles.folder, style, {zIndex: expanded ? 5 : order.indexOf(tab) + 1}]}>
    <View style={[styles.paper, {backgroundColor}]}/>
    <View style={[styles.tab, {backgroundColor, width: tab === 'chat' ? '85%' : '68%'}]}/>
    <GestureDetector gesture={pan}>
      <View collapsable={false}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded}}
          accessibilityLabel={expanded ? 'Back to desk' : names[tab]}
          onPress={expanded ? onClose : onOpen}
          style={[ui.row, {height: header, paddingHorizontal: 22, paddingTop: 4}]}>
          {tab === 'now' ? <Text style={{fontSize: 28, color: ink}}>✱</Text> : <Icon name={tab === 'chat' ? 'message-circle' : 'inbox'} size={26}/>}
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.heading}>{names[tab]}{tab === 'inbox' && unread ? '  ' + unread : ''}</Text>
          {expanded && <View style={{paddingTop: 13}}><Icon name="chevron-down"/></View>}
        </Pressable>
      </View>
    </GestureDetector>
    <View style={{flex: 1, paddingHorizontal: 22}}>{children}</View>
  </Animated.View>;
}

function Desk() {
  const s = useDesk();
  const {width, height: windowHeight} = useWindowDimensions();
  const [rootHeight, setRootHeight] = useState(windowHeight);
  const safe = useSafeAreaInsets();
  const [sheet, show] = useState('');
  // Android edge-to-edge windows can extend behind the keyboard even with adjustResize.
  // Use the visible viewport once, whether the system resized the root or not.
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const height = Math.min(rootHeight, keyboardTop ?? rootHeight);
  const overlap = rootHeight - height;
  const [focus, setFocus] = useState(false);
  const [full, setFull] = useState(false);
  const [fontsLoaded, fontError] = useFonts(Feather.font);
  const editing = keyboardTop !== null || focus;
  const expanded = s.folder !== 'now' || full || s.approval || editing;
  const active = editing && !s.approval ? 'chat' : s.folder;
  const close = () => {
    Keyboard.dismiss(); setFocus(false); setFull(false); s.open('now');
  };
  const open = (tab: Folder) => {
    if (s.approval) return;
    tap(); Keyboard.dismiss(); setFocus(false); s.open(tab); setFull(tab === 'now');
  };
  useEffect(() => {
    const up = Keyboard.addListener('keyboardDidShow', e => setKeyboardTop(e.endCoordinates.screenY));
    const down = Keyboard.addListener('keyboardDidHide', () => {setKeyboardTop(null);setFocus(false)});
    return () => {up.remove();down.remove()};
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!expanded || s.approval) return false;
      close(); return true;
    });
    return () => sub.remove();
  });
  const toolbar = safe.top + 54;
  const bottom = editing ? 6 : Math.max(10, safe.bottom);
  const dock = s.approval ? 0 : 68 + bottom;
  const header = Math.min(69, Math.max(49, height * .068));
  const stack = height - dock - 3 * header - 58;
  const raised = editing ? toolbar : Math.max(toolbar, Math.min(height * .43, height - dock - 315));
  const sceneHeight = Math.max(0, (expanded ? raised : stack) - toolbar + 25);
  const submit = () => {
    if (!s.online || !s.draft.trim()) return;
    Keyboard.dismiss(); setFocus(false); setFull(false); s.ask(s.draft);
  };
  if (!fontsLoaded && !fontError) return null;
  return <View style={styles.root} onLayout={e => setRootHeight(e.nativeEvent.layout.height)}>
    <StatusBar style="light"/>
    <View style={[ui.row, {paddingTop: safe.top, paddingLeft: 22, paddingRight: 10, height: toolbar}]}>
      <Text style={styles.logo}>auren</Text>
      <Button label="Connection settings" onPress={() => show('Auren Preview')} style={[ui.row,{gap: 7}]}>
        <View style={{height: 10, width: 10, borderRadius: 6, backgroundColor: s.online ? '#bcdf4f' : '#f9896d'}}/>
        <Text style={{color: cream, fontWeight: '600', fontSize: 16}}>{s.online ? 'Studio PC' : 'Offline'}</Text>
      </Button>
      <Button label="Settings" onPress={() => show('Auren Preview')}><Icon name="settings" color={cream}/></Button>
    </View>
    {!editing && <Pressable accessibilityLabel={expanded ? 'Show desk' : 'Preview settings'} accessibilityRole="button"
      onPress={expanded ? close : () => show('Auren Preview')}
      style={{height: sceneHeight, overflow:'hidden', opacity: s.online ? 1 : .42}}>
      <Scene width={width} height={sceneHeight}/>
    </Pressable>}
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, {bottom: overlap, overflow: 'hidden'}]}>
    {order.map((tab, i) => {
      const front = expanded && active === tab;
      const top = front ? raised : expanded ? height + 12 : stack + i * header;
      return <FolderPaper key={tab} tab={tab} top={top} header={header} expanded={front}
        onOpen={() => open(tab)} onClose={close}>
        <View style={{flex: 1, paddingBottom: dock || bottom}}>
          {front && tab === 'chat' ? <Chat/> : front && tab === 'inbox' ? <Inbox show={show}/> :
            tab === 'now' ? (full && !s.approval && s.online ? <Track/> : <Now/>) : null}
        </View>
      </FolderPaper>;
    })}
    {!s.approval && <View style={[styles.dock,{height: dock, paddingBottom: bottom,backgroundColor: paper[active]}]}>
      <View style={[ui.row, ui.rule, {flex: 1, gap: 9}]}>
        <Icon name="edit-3" size={19}/>
        <TextInput accessibilityLabel="Type a request" placeholder="Type a request" placeholderTextColor="#49403b"
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onSubmitEditing={submit}
          returnKeyType="send" style={[ui.body,{flex: 1, minHeight: 48}]} value={s.draft} onChangeText={s.type}/>
      </View>
      <Button label={s.draft.trim() ? 'Submit request' : 'Voice demo'} disabled={!s.online}
        onPress={() => s.draft.trim() ? submit() : show('Voice demo')} style={[ui.round,{backgroundColor: red, width: 50, height: 50}]}>
        <Icon name={s.draft.trim() ? 'arrow-up' : 'mic'} color="white" size={24}/>
      </Button>
      <Button label="Hands-free demo" disabled={!s.online} onPress={() => show('Hands-free demo')}><Icon name="headphones" size={25}/></Button>
    </View>}
    </View>
    <Sheets name={sheet} close={() => show('')}/>
  </View>;
}
export default function App() {
  return <GestureHandlerRootView style={{flex: 1}}><SafeAreaProvider><Desk/></SafeAreaProvider></GestureHandlerRootView>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#021722', overflow: 'hidden' },
  logo: { flex: 1, fontSize: 30, fontWeight: '800', letterSpacing: -1.4, color: cream },
  folder: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  paper: { position: 'absolute', left: 0, right: 0, top: 15, bottom: 0, borderTopRightRadius: 30 },
  tab: {position: 'absolute', left: 0, top: 0, height: 53, borderTopLeftRadius: 32, borderTopRightRadius: 34,
    borderTopWidth: 1, borderColor: '#ffffff80' },
  heading: { color: ink, fontSize: 25, fontWeight: '900', letterSpacing: -.9, flex: 1 },
  dock: {position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 18, flexDirection: 'row',
    alignItems: 'center', gap: 8, zIndex: 8},
});
