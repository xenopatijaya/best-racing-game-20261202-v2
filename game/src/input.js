// Keyboard and mouse input: held driving controls plus one-shot actions
// (confirm, pause, mute, reset) the main loop drains once per frame.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESET = 8;
export const ACTION_BACK = 16;
export const ACTION_MODE = 32;
export const ACTION_DIFF = 64;
export const ACTION_LAPS = 128;

const KEY_ACTIONS = {
  Enter: ACTION_CONFIRM,
  Space: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyM: ACTION_MUTE,
  KeyR: ACTION_RESET,
  Backspace: ACTION_BACK,
  KeyV: ACTION_MODE,
  KeyB: ACTION_DIFF,
  KeyN: ACTION_LAPS,
};

/** Create the input reader bound to the game canvas. */
export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let click = null;
  const mouse = { x: 0, y: 0, down: false };

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action) actions |= action;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }
  function onKeyUp(event) {
    held.delete(event.code);
  }
  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }
  function onPointerDown(event) {
    const p = toCanvas(event);
    mouse.x = p.x; mouse.y = p.y; mouse.down = true;
    click = { x: p.x, y: p.y };
    actions |= ACTION_CONFIRM;
  }
  function onPointerMove(event) {
    const p = toCanvas(event);
    mouse.x = p.x; mouse.y = p.y;
  }
  function onPointerUp() {
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  return {
    mouse,
    /** Driving controls for this frame: steer -1..1, throttle, brake, handbrake, nitro. */
    drive() {
      let steer = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) steer -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) steer += 1;
      if (steer === 0 && mouse.down) {
        const centre = canvas.width / 2;
        steer = Math.max(-1, Math.min(1, (mouse.x - centre) / 180));
      }
      return {
        steer,
        throttle: held.has('ArrowUp') || held.has('KeyW'),
        brake: held.has('ArrowDown') || held.has('KeyS'),
        handbrake: held.has('Space'),
        nitro: held.has('ShiftLeft') || held.has('ShiftRight') || held.has('KeyN'),
      };
    },
    /** Menu navigation keys as one-shot directions, drained with the actions. */
    menuDirection() {
      let dx = 0; let dy = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) dx -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) dx += 1;
      if (held.has('ArrowUp') || held.has('KeyW')) dy -= 1;
      if (held.has('ArrowDown') || held.has('KeyS')) dy += 1;
      return { dx, dy };
    },
    /** Take and clear the one-shot actions queued since the last frame. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Take and clear the last click position, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** True while any key is held (used to wake the audio context). */
    anyHeld() {
      return held.size > 0;
    },
  };
}
