/** Whether the game is being played by touch. A tablet with a keyboard can switch back and forth. */
// Only the main pointer is checked: some phones wrongly claim they can hover.
export const input = { touch: matchMedia('(pointer: coarse)').matches };

const apply = () => document.body.classList.toggle('touch', input.touch);
apply();

/** Follows whichever the player used last, and calls `changed` when it switches. */
export function watchInput(changed: () => void) {
  /** The last press; null after a key, since keys can click buttons too. */
  let last: string | null = null;
  const set = (touch: boolean) => {
    if (input.touch === touch) return;
    input.touch = touch;
    apply();
    changed();
  };
  const follow = () => last && set(last !== 'mouse');
  addEventListener('pointerdown', (e) => (last = e.pointerType || 'touch'), true);
  // iPhones send no click for a tap on the table, so that is caught on release. A press on a
  // button waits for its click, so the button isn't redrawn before it has worked.
  addEventListener('pointerup', (e) => !(e.target as Element).closest('button, input, label') && follow());
  addEventListener('click', follow);
  addEventListener('keydown', () => {
    last = null;
    set(false);
  }, true);
}
