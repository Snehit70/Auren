/** Every sheet that isn't a question: the connection, the menus, and what asks before something is lost. */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ConversationMenu } from './Conversation';
import { engine, tell } from './engine';
import { Swap } from './fade';
import { InboxMenu } from './Inbox';
import { remove } from './Items';
import { Dot } from './Settings';
import { askMic, openSheet, pairWith, push, say, useApp, useName, useNow, usePick } from './store';
import type { Sheet } from './store';
import { T } from './theme';
import { Button, Confirm, Do, Hair, Row, s as ui, SheetView } from './ui';
import { older, via, wire } from './words';

const close = () => openSheet(null);
const run = (p: Promise<unknown>) => { tell(p); close(); };
/** What starts Auren on an Omarchy PC. A Mac starts it from the menu bar. */
const START = 'systemctl --user start auren';

export function Sheets() {
  const sheet = useApp(s => s.sheet);
  return <Swap id={sheet?.kind ?? ''} ms={0} style={StyleSheet.absoluteFill}>{sheet && <One sheet={sheet} />}</Swap>;
}
function One({ sheet }: { sheet: Sheet }): ReactNode {
  const name = useName();
  const history = useApp(s => s.prefs.history);
  switch (sheet.kind) {
    case 'link': return <LinkSheet />;
    case 'mic': return <MicSheet />;
    case 'unpair': return <UnpairSheet />;
    case 'cert': return <CertSheet />;
    case 'conversationMenu': return <SheetView label="Conversation options" onClose={close}><ConversationMenu /></SheetView>;
    case 'inboxMenu': return <SheetView label="Inbox options" onClose={close}><InboxMenu /></SheetView>;
    case 'fresh': return (
      <Confirm title="Start fresh?" yes="Start fresh" bad={false} onNo={close} onYes={() => run(engine().startFresh(true))}
        more={`Auren forgets this conversation and drops any open question or waiting reply. ${history === 0 ? "History is off, so it won't be kept here." : 'You can still read it under Earlier.'}`} />
    );
    case 'clearHistory': return <Confirm title="Clear history on this phone?" more={`${name} keeps its own.`} yes="Clear" onNo={close} onYes={() => { run(engine().clearHistory()); say('History cleared'); }} />;
    case 'clearInbox': return (
      <Confirm title="Clear this phone's copy?" more={`${name} keeps its own.`} yes="Clear" onNo={close} onYes={() => { close(); remove(useApp.getState().inbox.items.map(i => i.id), 'Inbox cleared'); }} />
    );
    case 'stopDesk': return <Confirm title="Stop what's running at the desk?" yes="Stop it" onNo={close} onYes={() => run(engine().stop('desk'))} />;
    case 'historyOff': return (
      <Confirm title="Turn history off?" more="What this phone kept is deleted now, and nothing new is kept after you close the app." yes="Turn off" onNo={close} onYes={() => run(engine().history(0))} />
    );
    case 'effort': return (
      <Confirm title="Changing Claude's effort starts a fresh conversation." more="Auren forgets this conversation. You can still read it under Earlier." yes="Change and start fresh" bad={false} onNo={close}
        onYes={() => run(engine().set('effort', sheet.value))} />
    );
    case 'installs': return (
      <Confirm title="Allow Auren to install its own updates." more="Android asks for this once. Come back here after and the download starts." yes="Open settings" bad={false} onNo={close} onYes={() => run(engine().settings('install'))} />
    );
    case 'open': return (
      <Confirm title="Open this link?" yes="Open" bad={false} onNo={close} onYes={() => { close(); tell(engine().browse(sheet.url).then(r => { if (r !== 'ok') say('No app here can open this link.'); })); }}>
        <T selectable style={ui.gap8}>{sheet.url}</T>
        <Do icon="copy" color="text" onPress={() => { run(engine().copy(sheet.url, false)); say('Copied'); }}>Copy link</Do>
      </Confirm>
    );
    case 'unpaired': return (
      <SheetView label="Remove this phone on the PC" onClose={close}>
        <T size="question" weight="bold" accessibilityRole="header">Unpaired on this phone</T>
        <T color="second" style={ui.gap8}>{`${sheet.pc} didn't confirm it. Also remove it on the PC:`}</T>
        <Command text={`auren phone revoke ${sheet.id}`} />
        <Button kind="quiet" onPress={close} style={ui.gap16}>Close</Button>
      </SheetView>
    );
    case 'instead': return sheet.same ? (
      <Confirm title={`This phone is already paired with ${sheet.pc}.`} yes="Pair again" bad={false} no="Keep it" onNo={close} onYes={() => tell(pairWith(sheet.text))} />
    ) : (
      <SheetView label={`Pair with ${sheet.pc} instead?`} onClose={close}>
        <T size="question" weight="bold" accessibilityRole="header">{`Pair with ${sheet.pc} instead?`}</T>
        <T color="second" style={ui.gap8}>{`Once ${sheet.pc} is paired, this phone forgets ${name}, its inbox and its history.`}</T>
        <Button onPress={() => tell(pairWith(sheet.text))} style={ui.gap24}>{`Pair with ${sheet.pc}`}</Button>
        <Button kind="quiet" onPress={close} style={at.last}>{`Keep ${name}`}</Button>
      </SheetView>
    );
  }
}
/** Something to type on the PC. */
export function Command({ text }: { text: string }) {
  return (
    <View style={ui.gap12}>
      <T selectable weight="semi" size="row">{text}</T>
      <Do icon="copy" onPress={() => { tell(engine().copy(text, false)); say('Copied'); }}>Copy command</Do>
    </View>
  );
}

function LinkSheet() {
  const name = useName();
  const now = useNow(1000);
  const s = usePick(a => ({ link: a.link, ts: a.system.tailscale, nb: a.system.netbird }));
  const k = s.link.kind;
  const w = wire(s.link, name, now);
  const on = k === 'connected';
  const lost = k === 'unreachable' || k === 'refused' || k === 'connecting';
  const pair = () => push('pair:show');
  return (
    <SheetView label="Connection" onClose={close}>
      <View style={ui.line}><Dot kind={w.dot} size={13} /><T size="question" weight="bold" style={ui.shrink} accessibilityRole="header">{on ? name : w.long}</T></View>
      <T color="second" style={ui.gap8}>{on ? (via(s.link) ? `Connected by ${via(s.link)}, directly and encrypted.` : 'Connected directly and encrypted.') : w.more}</T>
      {older(s.link) && <T size="second" color="second" style={ui.gap8}>Some features need a newer Auren on the PC.</T>}
      {lost && <Button icon="arrows-clockwise" busy={s.link.trying} onPress={() => tell(engine().retry())} style={ui.gap16}>Try now</Button>}
      {k === 'nonet' && <Button icon="wifi-high" onPress={() => run(engine().settings('wifi'))} style={ui.gap16}>Network settings</Button>}
      {(k === 'identity' || k === 'revoked') && <Button icon="qr-code" onPress={pair} style={ui.gap16}>Pair again</Button>}
      <View style={ui.gap8}>
        {lost && s.ts && <><Row icon="arrow-square-out" title="Open Tailscale" onPress={() => run(engine().openApp('com.tailscale.ipn'))} /><Hair /></>}
        {lost && s.nb && <><Row icon="arrow-square-out" title="Open NetBird" onPress={() => run(engine().openApp('io.netbird.client'))} /><Hair /></>}
        {k === 'refused' && <>
          <Row icon="copy" title="Copy the start command" more={`On Omarchy: ${START}. On a Mac, open Auren.`} onPress={() => { tell(engine().copy(START, false)); say('Copied'); }} /><Hair />
          <Row icon="qr-code" title="Pair again" onPress={pair} /><Hair />
        </>}
        {k === 'identity' && <><Row icon="lock-simple" title="See details" onPress={() => openSheet({ kind: 'cert' })} /><Hair /></>}
        {k === 'revoked' && <><Row icon="trash" color="bad" title="Clear this phone" onPress={() => openSheet({ kind: 'unpair' })} /><Hair /></>}
        <Row icon="desktop-tower" title="Connection details" onPress={() => { push('settings'); push('pc'); }} />
      </View>
    </SheetView>
  );
}

function MicSheet() {
  const mic = useApp(s => s.mic);
  const allow = () => tell(askMic().then(ok => { if (ok) close(); }));
  const blocked = mic === 'blocked';
  return (
    <SheetView label="Microphone" onClose={close}>
      <T size="question" weight="bold" accessibilityRole="header">
        {blocked ? 'Android is blocking the microphone for Auren.' : mic === 'denied' ? 'No microphone access.' : 'Auren needs the microphone to hear you.'}
      </T>
      <T color="second" style={ui.gap8}>{mic === 'ask' ? 'Sound goes to your PC, then to the speech service it uses, AssemblyAI.' : 'Typing still works.'}</T>
      <Button icon={blocked ? 'arrow-square-out' : 'microphone'} onPress={blocked ? () => run(engine().settings('app')) : allow} style={ui.gap24}>{blocked ? 'Open Android settings' : mic === 'denied' ? 'Ask again' : 'Allow'}</Button>
      <Button kind="quiet" onPress={() => { close(); useApp.setState(s => ({ typing: s.typing + 1 })); }} style={at.last}>Type instead</Button>
    </SheetView>
  );
}

function UnpairSheet() {
  const name = useName();
  const [busy, setBusy] = useState(false);
  const s = usePick(a => ({ own: a.own, only: a.link.phones === 1, id: a.paired?.device ?? '' }));
  const go = async () => {
    setBusy(true);
    const sure = await engine().unpair();
    openSheet(sure || !s.id ? null : { kind: 'unpaired', pc: name, id: s.id });
  };
  return (
    <SheetView label={`Unpair ${name}?`} onClose={busy ? undefined : close}>
      <T size="question" weight="bold" accessibilityRole="header">{`Unpair ${name}?`}</T>
      <T color="second" style={ui.gap8}>{`This phone's inbox, history and pairing key will be deleted.${s.only ? ` This also starts a fresh conversation on ${name}.` : ''}`}</T>
      {!!s.own && <T weight="semi" color="warn" style={ui.gap12}>{"A request is still running. Unpairing won't stop it."}</T>}
      {!!s.own && <Button kind="quiet" icon="stop" onPress={() => tell(engine().stop(s.own))} style={ui.gap16}>Stop it</Button>}
      <Button kind="bad" busy={busy} onPress={() => tell(go())} style={s.own ? at.last : ui.gap24}>{s.own ? 'Unpair anyway' : 'Unpair'}</Button>
      <Button kind="quiet" off={busy} onPress={close} style={at.last}>Cancel</Button>
    </SheetView>
  );
}

const quads = (hex: string) => hex.toUpperCase().match(/.{1,4}/g)?.join(' ') ?? '';
function CertSheet() {
  const name = useName();
  const s = usePick(a => ({ want: a.pairing?.want || a.paired?.fp || '', got: a.pairing?.cert || a.link.cert, on: a.link.kind === 'connected' }));
  const got = s.got || (s.on ? s.want : '');
  const same = !!got && got.toLowerCase() === s.want.toLowerCase();
  return (
    <SheetView label="Certificate codes" onClose={close}>
      <T size="question" weight="bold" accessibilityRole="header">{same ? `This is ${name}.` : got ? "The codes don't match." : 'Certificate code'}</T>
      <T color="second" style={ui.gap8}>
        {same ? 'The certificate that answered is the one this phone was paired with.' : got ? 'Something else answered at your PC\'s address, so nothing was sent. If you reinstalled Auren, pair again with a new code.' : "This phone only talks to a PC that has this one."}
      </T>
      <T size="second" weight="semi" style={ui.gap16}>Paired with</T><T size="second" color="second" numbers selectable>{quads(s.want)}</T>
      {!!got && <><T size="second" weight="semi" style={ui.gap12}>Answered with</T><T size="second" color={same ? 'second' : 'bad'} numbers selectable>{quads(got)}</T></>}
      <Button kind="quiet" onPress={close} style={ui.gap24}>Close</Button>
    </SheetView>
  );
}
const at = StyleSheet.create({ last: { marginTop: 10 } });
