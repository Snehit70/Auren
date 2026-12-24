/** A button that changes what it does is deaf for a moment, and a press that began before the change does nothing. */
import { useCallback, useRef } from 'react';
import type { GestureResponderEvent } from 'react-native';

export const DEAF = 600;
export function useGuard(role: string) {
  const was = useRef(role);
  const since = useRef(0);
  const down = useRef('');
  if (was.current !== role) {
    was.current = role;
    since.current = Date.now();
  }
  const awake = useCallback(() => Date.now() - since.current >= DEAF, []);
  /** Whether a press that starts now may count. */
  const start = useCallback(() => {
    down.current = awake() ? was.current : '';
    return down.current;
  }, [awake]);
  /** What this press does, "" for nothing: it has to start and end on the same button. */
  const finish = useCallback(() => {
    const r = down.current === was.current ? down.current : '';
    down.current = '';
    return r;
  }, []);
  /** For an ordinary button. A screen reader's double tap has no touch before it, so only the wait counts. */
  const press = useCallback((run: () => void) => ({
    onPressIn: () => { start(); },
    onPress: (e?: GestureResponderEvent) => {
      const touched = !!e?.nativeEvent?.touches;
      const r = finish();
      if (r || (!touched && awake())) run();
    },
  }), [start, finish, awake]);
  return { awake, start, finish, press };
}

/** Fingers on the glass, so a question never takes a touch that was already there. The app's root and Talk keep it. */
export const touch = { fingers: 0, talk: false };
export const untouched = () => touch.fingers === 0 && !touch.talk;
