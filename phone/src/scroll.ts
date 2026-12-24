/** What a shell gives each page's list: where to report scrolling, so a folder can grow and a page keeps its place in either look. */
import { useMemo } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { Page } from './store';

type On = (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
export type Scroll = { onScroll?: On; onScrollBeginDrag?: On; scrollEventThrottle?: number; contentOffset?: { x: number; y: number } };

const place: Record<Page, number> = { now: 0, conversation: 0, inbox: 0 };
/** `grow` runs when a page is scrolled away from its start. */
export function useScroll(page: Page, grow?: () => void): Scroll {
  return useMemo(() => ({
    contentOffset: { x: 0, y: place[page] }, scrollEventThrottle: 32,
    onScroll: e => {
      const { y } = e.nativeEvent.contentOffset;
      place[page] = Math.max(0, y);
      if (y > 24) grow?.();
    },
  }), [page, grow]);
}
