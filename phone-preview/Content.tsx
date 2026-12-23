import { useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useDesk } from './store';
import { Button, Icon, Track, ui, cream, ink } from './ui';
import { Picture } from './Picture';

export const files = ['Manali', 'Trip notes.pdf', 'Route to Manali'];
export function Inbox({ show }: {show: (name: string) => void}) {
  const { saved, save } = useDesk();
  return <ScrollView keyboardShouldPersistTaps="handled">
    {files.map((name, i) => <View key={name} style={[ui.row, ui.rule, { paddingVertical: 9 }]}>
      <Button label={'Open ' + name} onPress={() => show(name)} style={[ui.row, {flex: 1, justifyContent: 'flex-start'}]}>
        {i === 0 ? <Picture width={78}/> : <Icon name={i === 1 ? 'file-text' : 'link'} size={26}/>}
        <View style={{flex: 1}}>
          <Text style={[ui.title, i === 1 && {backgroundColor: cream, padding: 8, borderRadius: 3}]}>{name}</Text>
          <Text style={ui.small}>{saved.includes(name) ? 'Saved in preview' : ['2 photos', '2.1 MB', 'Map link'][i]}</Text>
        </View>
      </Button>
      <Button label={(saved.includes(name) ? 'Unsave ' : 'Save ') + name} onPress={() => save(name)}>
        <Icon name={saved.includes(name) ? 'check' : 'bookmark'}/>
      </Button>
    </View>)}
  </ScrollView>;
}

export function Chat() {
  const entries = useDesk(s => s.entries);
  const list = useRef<ScrollView>(null);
  return <ScrollView ref={list} keyboardShouldPersistTaps="handled"
    onContentSizeChange={() => list.current?.scrollToEnd({animated: false})}>
    {entries.map(({who, text, track}, i) =>
      <View key={i} style={[{ paddingVertical: 7 }, who === 'Auren' && ui.rule]}>
        <Text style={[ui.small, { color: who === 'You' ? '#3f475f' : ink, marginBottom: 3 }]}>{who}</Text>
        {track ? <Track/> : <Text selectable style={ui.body}>{text}</Text>}
      </View>)}
  </ScrollView>;
}
export function Now() {
  const { online, connect, playing, play, approval, entries, answer } = useDesk();
  if (!online) return <Button label="Reconnect" style={[ui.row,{justifyContent:'flex-start'}]} onPress={connect}>
    <Icon name="wifi-off"/><Text style={ui.body}>Offline · Reconnect</Text>
  </Button>;
  if (approval) return <ScrollView>
    <Text style={ui.small}>Preview only · Nothing will be sent</Text>
    <Text style={[ui.title, {marginVertical: 14}]}>Approve this request?</Text>
    <Text style={ui.body}>{entries[entries.length - 1]?.text}</Text>
    <View style={[ui.row, {marginTop: 20}]}>
      {[false, true].map(yes => <Button key={String(yes)} label={yes ? 'Approve' : 'Decline'} onPress={() => answer(yes)}
        style={{backgroundColor: yes ? ink : '#e8cbaa', flex: 1, borderRadius: 14}}>
        <Text style={[ui.title, yes && {color: cream}]}>{yes ? 'Approve' : 'Decline'}</Text>
      </Button>)}
    </View>
  </ScrollView>;
  return <Button label={playing ? 'Pause Spotify' : 'Resume Spotify'} onPress={play}
    style={[ui.row, {justifyContent: 'flex-start'}]}>
    <Icon name={playing ? 'pause-circle' : 'play-circle'}/>
    <Text style={ui.body}>{playing ? 'Playing Space Song' : 'Paused Spotify'}</Text>
  </Button>;
}
