// Keeps the screen on while there's something to think about on it.
import { onCleanup } from './dom.ts';

/** With no touch for this long you've left, and the phone may sleep as it likes. */
const AWAY_MS = 5 * 60_000;
const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;

/** For as long as the screen it's called from is open. A phone can refuse, to save its battery; the next touch asks again. */
export function stayAwake(): void {
  if (!('wakeLock' in navigator)) return;
  let on = false;
  let held: WakeLockSentinel | undefined;
  let asking = false;
  let timer = 0;

  const rest = () => {
    on = false;
    clearTimeout(timer);
    void held?.release();
    held = undefined;
  };
  const hold = async () => {
    if (asking || (held && !held.released) || document.visibilityState !== 'visible') return;
    asking = true;
    try {
      held = await navigator.wakeLock.request('screen');
    } catch {
      held = undefined;
    }
    asking = false;
    if (!on) rest();
  };
  const touched = () => {
    on = true;
    clearTimeout(timer);
    timer = window.setTimeout(rest, AWAY_MS);
    void hold();
  };
  // The browser lets go by itself when the page is hidden.
  const seen = () => {
    if (document.visibilityState === 'visible') touched();
  };

  for (const t of TOUCHES) addEventListener(t, touched, { passive: true });
  document.addEventListener('visibilitychange', seen);
  touched();
  onCleanup(() => {
    for (const t of TOUCHES) removeEventListener(t, touched);
    document.removeEventListener('visibilitychange', seen);
    rest();
  });
}
