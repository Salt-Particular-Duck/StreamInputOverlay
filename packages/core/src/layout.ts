import type { InputEvent, KeyId } from "./events";

/**
 * Which inputs an overlay shows. The agent uses this to decide what may leave the hook:
 * anything a layout does not show is dropped before it reaches the page.
 */
export interface Layout {
  id: string;
  name: string;
  /** Key IDs shown, in display order. */
  keys: KeyId[];
  /** Optional key widths in key units, overriding the standard keyboard width. */
  widths?: Record<KeyId, number>;
  mouse: {
    buttons: boolean;
    wheel: boolean;
    /** Pointer movement. Off by default: noisy on stream and high-frequency. */
    movement: boolean;
  };
}

const letters = (s: string) => [...s].map((c) => `Key${c}`);
const digits = (s: string) => [...s].map((c) => `Digit${c}`);
const fkeys = (n: number) => Array.from({ length: n }, (_, i) => `F${i + 1}`);

const FULL_KEYBOARD: KeyId[] = [
  "Escape",
  ...fkeys(12),
  "Backquote",
  ...digits("1234567890"),
  "Minus",
  "Equal",
  "Backspace",
  "Tab",
  ...letters("QWERTYUIOP"),
  "BracketLeft",
  "BracketRight",
  "Backslash",
  "CapsLock",
  ...letters("ASDFGHJKL"),
  "Semicolon",
  "Quote",
  "Enter",
  "ShiftLeft",
  ...letters("ZXCVBNM"),
  "Comma",
  "Period",
  "Slash",
  "ShiftRight",
  "ControlLeft",
  "MetaLeft",
  "AltLeft",
  "Space",
  "AltRight",
  "MetaRight",
  "ControlRight",
  "ArrowUp",
  "ArrowLeft",
  "ArrowDown",
  "ArrowRight",
];

export const PRESETS: readonly Layout[] = [
  {
    id: "wasd",
    name: "WASD cluster",
    keys: [
      "Escape",
      ...digits("12345"),
      "Tab",
      ...letters("QWERT"),
      "CapsLock",
      ...letters("ASDFG"),
      "ShiftLeft",
      ...letters("ZXCV"),
      "ControlLeft",
      "AltLeft",
      "Space",
    ],
    // A short space bar that ends level with G, instead of the full 6.25u.
    widths: { Space: 3 },
    mouse: { buttons: true, wheel: true, movement: false },
  },
  {
    id: "keyboard",
    name: "Full keyboard",
    keys: FULL_KEYBOARD,
    mouse: { buttons: true, wheel: true, movement: false },
  },
  {
    id: "mouse",
    name: "Mouse only",
    keys: [],
    mouse: { buttons: true, wheel: true, movement: false },
  },
];

export const DEFAULT_LAYOUT_ID = "wasd";

export function getPreset(id: string): Layout | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** True when the layout shows this event. Everything else must be dropped by the agent. */
export function layoutShows(layout: Layout, event: InputEvent): boolean {
  switch (event.kind) {
    case "key":
      return layout.keys.includes(event.key);
    case "button":
      return layout.mouse.buttons;
    case "wheel":
      return layout.mouse.wheel;
    case "move":
      return layout.mouse.movement;
    default:
      return false;
  }
}

/** Validates a layout from untrusted JSON. Unknown settings are ignored; bad entries are dropped. */
export function parseLayout(raw: unknown): Layout | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id === "") return null;
  const keys = Array.isArray(r.keys)
    ? r.keys.filter((k): k is string => typeof k === "string" && k !== "")
    : [];
  const m = (typeof r.mouse === "object" && r.mouse !== null ? r.mouse : {}) as Record<
    string,
    unknown
  >;
  const widths: Record<KeyId, number> = {};
  if (typeof r.widths === "object" && r.widths !== null) {
    for (const [k, w] of Object.entries(r.widths)) {
      if (typeof w === "number" && Number.isFinite(w) && w >= 0.5 && w <= 10) widths[k] = w;
    }
  }
  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name : r.id,
    keys: [...new Set(keys)],
    ...(Object.keys(widths).length ? { widths } : {}),
    mouse: {
      buttons: m.buttons === true,
      wheel: m.wheel === true,
      movement: m.movement === true,
    },
  };
}
