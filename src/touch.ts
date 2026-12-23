/** Whether the game is being played by touch. A tablet with a keyboard can switch back and forth. */
export const input = { touch: matchMedia('(hover: none) and (pointer: coarse)').matches };

const apply = () => document.body.classList.toggle('touch', input.touch);
apply();

/** Follows whichever the player used last, and calls `changed` when it switches. */
export function watchInput(changed: () => void) {
  const set = (touch: boolean) => {
    if (input.touch === touch) return;
    input.touch = touch;
    apply();
    changed();
  };
  // On release, so the screen is never redrawn under a finger that is pressing a button.
  addEventListener('click', (e) => set((e as PointerEvent).pointerType === 'touch' || (input.touch && (e as PointerEvent).pointerType !== 'mouse')));
  addEventListener('keydown', () => set(false), true);
}
