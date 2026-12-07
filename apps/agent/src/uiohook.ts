/**
 * The real global input hook, via uiohook-napi.
 *
 * This module only ever *reads* input. Never call uiohook's keyTap or keyToggle: sending input
 * would make the agent look like (and be) something other than a display tool.
 */
import type { InputEvent, KeyId, MouseButton } from "@sio/core";
import { type RawMouseInput, startRawMouse } from "./rawmouse";
import { InputSource } from "./source";

/** uiohook key names that differ from the W3C `KeyboardEvent.code` name. */
const RENAMES: Record<string, KeyId> = {
  Ctrl: "ControlLeft",
  CtrlRight: "ControlRight",
  Alt: "AltLeft",
  AltRight: "AltRight",
  Shift: "ShiftLeft",
  ShiftRight: "ShiftRight",
  Meta: "MetaLeft",
  MetaRight: "MetaRight",
  // Numpad keys with Num Lock off report as navigation keys; show them as the numpad key.
  NumpadInsert: "Numpad0",
  NumpadEnd: "Numpad1",
  NumpadArrowDown: "Numpad2",
  NumpadPageDown: "Numpad3",
  NumpadArrowLeft: "Numpad4",
  NumpadArrowRight: "Numpad6",
  NumpadHome: "Numpad7",
  NumpadArrowUp: "Numpad8",
  NumpadPageUp: "Numpad9",
  NumpadDelete: "NumpadDecimal",
};

/** Converts uiohook's key name table (`UiohookKey`) to a keycode → key ID map. */
export function buildKeymap(uiohookKeys: Readonly<Record<string, number>>): Map<number, KeyId> {
  const map = new Map<number, KeyId>();
  for (const [name, code] of Object.entries(uiohookKeys)) {
    if (typeof code !== "number") continue;
    let id = RENAMES[name];
    if (!id) {
      if (/^[A-Z]$/.test(name)) id = `Key${name}`;
      else if (/^[0-9]$/.test(name)) id = `Digit${name}`;
      else id = name;
    }
    map.set(code, id);
  }
  return map;
}

/** libuiohook button numbers. */
const BUTTONS: Record<number, MouseButton> = {
  1: "left",
  2: "right",
  3: "middle",
  4: "back",
  5: "forward",
};

const WHEEL_VERTICAL = 3;
const WHEEL_HORIZONTAL = 4;

/** Minimal shapes of the uiohook events we read. */
export interface RawKey {
  keycode: number;
}
export interface RawMouse {
  button: unknown;
  x: number;
  y: number;
}
export interface RawWheel {
  direction: number;
  rotation: number;
}

export function convertKey(keymap: Map<number, KeyId>, e: RawKey, down: boolean, t: number) {
  const key = keymap.get(e.keycode);
  return key ? ({ kind: "key", key, down, t } satisfies InputEvent) : null;
}

export function convertButton(e: RawMouse, down: boolean, t: number) {
  const button = typeof e.button === "number" ? BUTTONS[e.button] : undefined;
  return button ? ({ kind: "button", button, down, t } satisfies InputEvent) : null;
}

export function convertWheel(e: RawWheel, t: number) {
  const step = Math.sign(e.rotation);
  if (step === 0) return null;
  if (e.direction === WHEEL_VERTICAL)
    return { kind: "wheel", dx: 0, dy: step, t } satisfies InputEvent;
  if (e.direction === WHEEL_HORIZONTAL)
    return { kind: "wheel", dx: step, dy: 0, t } satisfies InputEvent;
  return null;
}

/** Largest believable jump between two hook events, in pixels; bigger ones are dropped. */
export const MAX_MOVE_STEP = 2000;

/**
 * Turns the hook's cursor positions into movement since the previous event, so the cursor's
 * position never leaves the agent. The first event only sets the starting point.
 */
export function createMovementTracker() {
  let last: { x: number; y: number } | undefined;
  return (x: number, y: number, t: number): InputEvent | null => {
    const prev = last;
    last = { x, y };
    if (!prev) return null;
    const dx = x - prev.x;
    const dy = y - prev.y;
    if (dx === 0 && dy === 0) return null;
    if (Math.abs(dx) > MAX_MOVE_STEP || Math.abs(dy) > MAX_MOVE_STEP) return null;
    return { kind: "move", dx, dy, t };
  };
}

export class UiohookSource extends InputSource {
  private hook: { stop(): void; removeAllListeners(): unknown } | undefined;
  private rawMouse: RawMouseInput | undefined;

  async start(): Promise<void> {
    // Loaded lazily so tests and --demo never touch the native hook.
    const { uIOhook, UiohookKey } = await import("uiohook-napi");
    const keymap = buildKeymap(UiohookKey);
    const send = (e: InputEvent | null) => {
      if (e) this.emit(e);
    };
    uIOhook.on("keydown", (e) => send(convertKey(keymap, e, true, Date.now())));
    uIOhook.on("keyup", (e) => send(convertKey(keymap, e, false, Date.now())));
    uIOhook.on("mousedown", (e) => send(convertButton(e, true, Date.now())));
    uIOhook.on("mouseup", (e) => send(convertButton(e, false, Date.now())));
    uIOhook.on("wheel", (e) => send(convertWheel(e, Date.now())));
    // Movement comes from raw input when possible: it reads the mouse itself, so it works in
    // games that lock or re-centre the cursor. Cursor movement is the fallback.
    try {
      this.rawMouse = await startRawMouse((dx, dy) =>
        this.emit({ kind: "move", dx, dy, t: Date.now() }),
      );
    } catch (err) {
      console.warn(
        `Raw mouse input is unavailable (${(err as Error).message}); ` +
          `movement will follow the cursor instead.`,
      );
      const movement = createMovementTracker();
      uIOhook.on("mousemove", (e) => send(movement(e.x, e.y, Date.now())));
    }
    uIOhook.start();
    this.hook = uIOhook;
  }

  stop(): void {
    this.rawMouse?.stop();
    this.rawMouse = undefined;
    this.hook?.stop();
    this.hook?.removeAllListeners();
    this.hook = undefined;
  }
}
