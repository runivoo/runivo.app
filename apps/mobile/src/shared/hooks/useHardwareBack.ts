import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android's back button/gesture inside a multi-step flow: `onBack` returns true
 * when it handled the press (went back a step), false to let navigation close
 * the screen. Only Android fires this event, so iOS is unaffected.
 */
export function useHardwareBack(onBack: () => boolean): void {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => ref.current());
    return () => sub.remove();
  }, []);
}
