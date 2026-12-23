import { create } from 'zustand';

export type Folder = 'now' | 'inbox' | 'chat';
export type Entry = { who: 'You' | 'Auren'; text: string; track?: boolean };
const initial = (): Entry[] => [
  { who: 'You', text: 'What’s playing on my PC?' },
  { who: 'Auren', text: 'Space Song', track: true },
  { who: 'You', text: 'Pause the music.' },
  { who: 'Auren', text: 'Paused Spotify.' },
];

type Desk = {
  folder: Folder;
  draft: string;
  playing: boolean;
  online: boolean;
  unread: number;
  entries: Entry[];
  saved: string[];
  approval: boolean;
  haptics: boolean;
  open: (tab: Folder) => void;
  type: (draft: string) => void;
  ask: (message: string) => void;
  answer: (yes: boolean) => void;
  play: () => void;
  connect: () => void;
  save: (name: string) => void;
  reset: () => void;
};
const defaults = () => ({
  folder: 'now' as Folder, draft: '', playing: false, online: true, unread: 2,
  entries: initial(), saved: [] as string[], approval: false, haptics: true,
});
export const useDesk = create<Desk>((set, get) => ({
  ...defaults(),
  open: folder => set(s => ({ folder, unread: folder === 'inbox' ? 0 : s.unread })),
  type: draft => set({ draft }),
  ask: message => {
    const text = message.trim();
    const s = get();
    if (!text || !s.online || s.approval) return;
    const entries: Entry[] = [...s.entries, { who: 'You', text }];
    let playing = s.playing;
    let reply = 'This is a preview. Try “Play music” or “Show my files”.';
    let folder: Folder = 'chat';
    if (/^(send|message|tell|text)\b/i.test(text)) {
      set({ approval: true, entries, folder: 'now', draft: '' });
      return;
    }
    if (/inbox|files|photos|manali/i.test(text)) {
      folder = 'inbox';
      reply = 'Your Manali photos and notes are in the inbox.';
    } else if (/pause|stop/i.test(text)) {
      playing = false;
      reply = 'Paused Spotify.';
    } else if (/play|music|resume/i.test(text)) {
      playing = true;
      reply = 'Playing Space Song by Beach House.';
    }
    set({ draft: '', entries: [...entries, { who: 'Auren', text: reply }],
      playing, folder, unread: folder === 'inbox' ? 0 : s.unread });
  },
  answer: yes => set(s => !s.approval ? s : ({
    approval: false, folder: 'chat', entries: [...s.entries,
      { who: 'Auren', text: yes ? 'Approved in preview. No message was sent.' : 'Declined. Nothing was sent.' }],
  })),
  play: () => set(s => !s.online ? s : ({ playing: !s.playing })),
  connect: () => set(s => ({ online: !s.online })),
  save: name => set(s => ({ saved: s.saved.includes(name)
    ? s.saved.filter(x => x !== name) : [...s.saved, name] })),
  reset: () => set(defaults()),
}));
