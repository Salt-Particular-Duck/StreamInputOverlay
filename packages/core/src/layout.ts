import type { InputEvent, KeyId } from "./events";
import { parseTheme, type Theme } from "./theme";

/** A rectangle in key units (1u = one letter key). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Which inputs an overlay shows, where, and how they look. The agent uses `keys` and `mouse`
 * to decide what may leave the hook: anything a layout does not show is dropped before it
 * reaches the page.
 */
export interface Layout {
  id: string;
  name: string;
  /** Key IDs shown, in display order. */
  keys: KeyId[];
  /** Optional key widths in key units, overriding the standard keyboard width. */
  widths?: Record<KeyId, number>;
  /** Optional free placement per key. Keys without one use the standard keyboard position. */
  placements?: Record<KeyId, Rect>;
  /** Optional custom key labels (plain text). */
  labels?: Record<KeyId, string>;
  mouse: {
    buttons: boolean;
    wheel: boolean;
    /** Pointer movement. Off by default: noisy on stream and high-frequency. */
    movement: boolean;
    /** Optional position in key units. Without it the mouse sits to the right of the keys. */
    x?: number;
    y?: number;
  };
  /** Pixels per key unit. Defaults to DEFAULT_UNIT_PX. */
  unit?: number;
  theme?: Theme;
}

/** IDs of saved layouts: also their file names and overlay URLs. */
export const LAYOUT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const MAX_LAYOUT_KEYS = 200;
export const MAX_LABEL_LENGTH = 12;
export const UNIT_RANGE = { min: 24, max: 128 } as const;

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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Key IDs are W3C code names: letters and digits only. */
const KEY_ID = /^[A-Za-z0-9]{1,32}$/;

function parseRect(raw: unknown): Rect | null {
  if (!isObj(raw)) return null;
  const { x, y, w, h } = raw;
  if (!inRange(x, -1, 80) || !inRange(y, -1, 80)) return null;
  if (!inRange(w, 0.5, 10) || !inRange(h, 0.5, 10)) return null;
  return { x, y, w, h };
}

/** Removes control characters and trims to `max` characters. */
const cleanText = (s: string, max: number) =>
  [...s.replace(/[\u0000-\u001f\u007f]/g, "").trim()].slice(0, max).join("");

/**
 * Validates a layout from untrusted JSON. Unknown settings are ignored, bad entries are dropped,
 * and the result is always safe to render and to use as a filter.
 */
export function parseLayout(raw: unknown): Layout | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== "string" || !LAYOUT_ID_PATTERN.test(raw.id)) return null;
  const keys = Array.isArray(raw.keys)
    ? [...new Set(raw.keys.filter((k): k is string => typeof k === "string" && KEY_ID.test(k)))]
    : [];
  keys.splice(MAX_LAYOUT_KEYS);
  const shown = new Set(keys);

  const widths: Record<KeyId, number> = {};
  if (isObj(raw.widths)) {
    for (const [k, w] of Object.entries(raw.widths)) {
      if (shown.has(k) && inRange(w, 0.5, 10)) widths[k] = w;
    }
  }
  const placements: Record<KeyId, Rect> = {};
  if (isObj(raw.placements)) {
    for (const [k, r] of Object.entries(raw.placements)) {
      const rect = shown.has(k) ? parseRect(r) : null;
      if (rect) placements[k] = rect;
    }
  }
  const labels: Record<KeyId, string> = {};
  if (isObj(raw.labels)) {
    for (const [k, l] of Object.entries(raw.labels)) {
      if (shown.has(k) && typeof l === "string") {
        const label = cleanText(l, MAX_LABEL_LENGTH);
        if (label) labels[k] = label;
      }
    }
  }

  const m = isObj(raw.mouse) ? raw.mouse : {};
  const mouse: Layout["mouse"] = {
    buttons: m.buttons === true,
    wheel: m.wheel === true,
    movement: m.movement === true,
  };
  if (inRange(m.x, -1, 80) && inRange(m.y, -1, 80)) {
    mouse.x = m.x;
    mouse.y = m.y;
  }

  const name = typeof raw.name === "string" ? cleanText(raw.name, 60) : "";
  return {
    id: raw.id,
    name: name || raw.id,
    keys,
    ...(Object.keys(widths).length ? { widths } : {}),
    ...(Object.keys(placements).length ? { placements } : {}),
    ...(Object.keys(labels).length ? { labels } : {}),
    mouse,
    ...(inRange(raw.unit, UNIT_RANGE.min, UNIT_RANGE.max) ? { unit: Math.round(raw.unit) } : {}),
    ...(raw.theme !== undefined ? { theme: parseTheme(raw.theme) } : {}),
  };
}
