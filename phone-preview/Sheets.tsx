import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, cream, ink, ui } from './ui';
import { useDesk } from './store';
import { Picture } from './Picture';
import { files } from './Content';

export function Sheets({ name, close }: { name: string; close: () => void }) {
  const s = useDesk();
  const insets = useSafeAreaInsets();
  const voice = name === 'Voice demo' || name === 'Hands-free demo';
  return <Modal transparent animationType="slide" visible={!!name} onRequestClose={close} statusBarTranslucent>
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityLabel="Dismiss" onPress={close} style={[StyleSheet.absoluteFill, {backgroundColor: '#030e1bb0'}]}/>
      <View style={{backgroundColor: cream, borderTopLeftRadius: 28, borderTopRightRadius: 28,
        padding: 22, paddingBottom: insets.bottom + 18, maxHeight: '86%'}}>
        <View style={ui.row}>
          <Text style={[ui.title, {fontSize: 25, flex: 1}]}>{name}</Text>
          <Button label="Close" onPress={close}><Icon name="x"/></Button>
        </View>
        <ScrollView contentContainerStyle={{gap: 14, paddingVertical: 12}}>
          {name === 'Auren Preview' ? <>
            <Text style={ui.body}>This demo runs on your phone. The PC, music and files are simulated. Nothing is recorded or sent.</Text>
            <View style={ui.row}><Text style={[ui.title, {flex: 1}]}>Studio PC online</Text><Switch value={s.online} onValueChange={s.connect}/></View>
            <View style={ui.row}><Text style={[ui.title, {flex: 1}]}>Haptics</Text><Switch value={s.haptics} onValueChange={value => useDesk.setState({haptics: value})}/></View>
            <Button label="Try approval" disabled={!s.online || s.approval} onPress={() => {
              s.ask('Tell Mira I’ll be ten minutes late.'); close();
            }} style={ui.rule}><Text style={ui.title}>Try an approval</Text></Button>
            <Button label="Reset preview" onPress={() => {s.reset(); close()}}><Text style={ui.title}>Reset preview</Text></Button>
          </> : voice ? <>
            <Text style={ui.body}>Choose a sample phrase. The microphone stays off.</Text>
            {['Play music', 'Show my files', 'Tell Mira I’m on my way.'].map(text =>
              <Button key={text} label={text} style={[ui.rule,{alignItems:'flex-start'}]} onPress={() => {s.ask(text); close()}}>
                <Text style={ui.title}>{text}</Text>
              </Button>)}
          </> : <>
            {name === files[0] && <View style={{alignItems:'center'}}><Picture width={230}/></View>}
            <Text style={ui.body}>{name === files[0] ? 'Manali · Two photos from Studio PC' :
              name === files[1] ? 'Day 1 · Walk through Old Manali.\nDay 2 · Sunrise at Solang Valley.\nDay 3 · Return via Kullu.' : 'Chandigarh → Mandi → Kullu → Manali'}</Text>
            <Button label="Toggle saved" onPress={() => s.save(name)} style={{backgroundColor: ink, borderRadius: 14}}>
              <Text style={[ui.title, {color: cream}]}>{s.saved.includes(name) ? 'Remove from saved' : 'Save in preview'}</Text>
            </Button>
          </>}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
