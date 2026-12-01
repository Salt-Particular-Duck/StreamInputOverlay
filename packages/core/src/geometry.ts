import type { KeyId } from "./events";
import type { Layout } from "./layout";

/** A key's place on a standard ANSI keyboard, in key units (1u = one letter key). */
export interface KeyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Default size of 1u in pixels. */
export const DEFAULT_UNIT_PX = 48;

/** Size of the mouse drawing, in key units, and the gap between it and the keys. */
export const MOUSE_SIZE = { w: 2.5, h: 4 } as const;
export const MOUSE_GAP = 0.5;

const GEOMETRY = new Map<KeyId, KeyRect>();

function row(y: number, x: number, keys: (KeyId | [KeyId, number] | number)[]) {
  for (const k of keys) {
    if (typeof k === "number") {
      x += k; // a gap
      continue;
    }
    const [id, w] = typeof k === "string" ? [k, 1] : k;
    GEOMETRY.set(id, { x, y, w, h: 1 });
    x += w;
  }
}

const L = (s: string) => [...s].map((c) => `Key${c}`);
const D = (s: string) => [...s].map((c) => `Digit${c}`);

// Main block. The function row sits half a unit above the number row.
row(0, 0, ["Escape", 1, "F1", "F2", "F3", "F4", 0.5, "F5", "F6", "F7", "F8", 0.5]);
row(0, 11, ["F9", "F10", "F11", "F12"]);
row(1.5, 0, ["Backquote", ...D("1234567890"), "Minus", "Equal", ["Backspace", 2]]);
row(2.5, 0, [["Tab", 1.5], ...L("QWERTYUIOP"), "BracketLeft", "BracketRight", ["Backslash", 1.5]]);
row(3.5, 0, [["CapsLock", 1.75], ...L("ASDFGHJKL"), "Semicolon", "Quote", ["Enter", 2.25]]);
row(4.5, 0, [
  ["ShiftLeft", 2.25],
  ...L("ZXCVBNM"),
  "Comma",
  "Period",
  "Slash",
  ["ShiftRight", 2.75],
]);
row(5.5, 0, [
  ["ControlLeft", 1.25],
  ["MetaLeft", 1.25],
  ["AltLeft", 1.25],
  ["Space", 6.25],
  ["AltRight", 1.25],
  ["MetaRight", 1.25],
  1.25,
  ["ControlRight", 1.25],
]);

// Navigation and arrows.
row(0, 15.25, ["PrintScreen", "ScrollLock"]);
row(1.5, 15.25, ["Insert", "Home", "PageUp"]);
row(2.5, 15.25, ["Delete", "End", "PageDown"]);
row(4.5, 16.25, ["ArrowUp"]);
row(5.5, 15.25, ["ArrowLeft", "ArrowDown", "ArrowRight"]);

// Numpad.
row(1.5, 18.5, ["NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract"]);
row(2.5, 18.5, ["Numpad7", "Numpad8", "Numpad9"]);
row(3.5, 18.5, ["Numpad4", "Numpad5", "Numpad6"]);
row(4.5, 18.5, ["Numpad1", "Numpad2", "Numpad3"]);
row(5.5, 18.5, [["Numpad0", 2], "NumpadDecimal"]);
GEOMETRY.set("NumpadAdd", { x: 21.5, y: 2.5, w: 1, h: 2 });
GEOMETRY.set("NumpadEnter", { x: 21.5, y: 4.5, w: 1, h: 2 });

/** Where a key sits on a standard keyboard, or undefined for keys with no fixed place. */
export function keyRect(key: KeyId): KeyRect | undefined {
  return GEOMETRY.get(key);
}

export interface PlacedKey extends KeyRect {
  key: KeyId;
}

export interface OverlayGeometry {
  /** Keys shifted so the top-left key starts at 0,0. */
  keys: PlacedKey[];
  /** Mouse position, or null when the layout shows no mouse. */
  mouse: KeyRect | null;
  /** Total size in key units. */
  width: number;
  height: number;
}

export const showsMouse = (layout: Layout) =>
  layout.mouse.buttons || layout.mouse.wheel || layout.mouse.movement;

/**
 * Places a layout's keys and mouse. A key uses its custom placement if it has one, otherwise
 * its standard keyboard position. Keys with neither are laid out in an extra row under the
 * others, so an unknown key is still shown rather than dropped. Everything is shifted so the
 * top-left item starts at 0,0.
 */
export function placeLayout(layout: Layout): OverlayGeometry {
  const known: PlacedKey[] = [];
  const unknown: KeyId[] = [];
  for (const key of layout.keys) {
    const placed = layout.placements?.[key];
    const r = placed ?? keyRect(key);
    if (placed) known.push({ key, ...placed });
    else if (r) known.push({ key, ...r, w: layout.widths?.[key] ?? r.w });
    else unknown.push(key);
  }

  const hasMouse = showsMouse(layout);
  const { x: mx, y: my } = layout.mouse;
  const fixedMouse = hasMouse && mx !== undefined && my !== undefined ? { x: mx, y: my } : null;

  const xs = [...known.map((k) => k.x), ...(fixedMouse ? [fixedMouse.x] : [])];
  const ys = [...known.map((k) => k.y), ...(fixedMouse ? [fixedMouse.y] : [])];
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const keys = known.map((k) => ({ ...k, x: k.x - minX, y: k.y - minY }));
  let width = known.length ? Math.max(...keys.map((k) => k.x + k.w)) : 0;
  let height = known.length ? Math.max(...keys.map((k) => k.y + k.h)) : 0;

  let mouse: KeyRect | null = null;
  if (fixedMouse) {
    mouse = { x: fixedMouse.x - minX, y: fixedMouse.y - minY, ...MOUSE_SIZE };
    width = Math.max(width, mouse.x + mouse.w);
    height = Math.max(height, mouse.y + mouse.h);
  }

  if (unknown.length) {
    const y = height ? height + 0.5 : 0;
    unknown.forEach((key, i) => keys.push({ key, x: i, y, w: 1, h: 1 }));
    width = Math.max(width, unknown.length);
    height = y + 1;
  }

  if (hasMouse && !fixedMouse) {
    const x = width ? width + MOUSE_GAP : 0;
    // Bottom-align the mouse with the keys so it sits beside the WASD hand.
    const y = Math.max(0, height - MOUSE_SIZE.h);
    mouse = { x, y, ...MOUSE_SIZE };
    width = x + MOUSE_SIZE.w;
    height = Math.max(height, y + MOUSE_SIZE.h);
  }

  return { keys, mouse, width, height };
}

/**
 * A copy of a layout with every key and the mouse given an explicit placement, so it can be
 * edited freely. Standard positions are kept exactly as they were drawn.
 */
export function toEditable(layout: Layout, id: string, name: string): Layout {
  const g = placeLayout(layout);
  const placements: Record<KeyId, KeyRect> = {};
  for (const k of g.keys) placements[k.key] = { x: k.x, y: k.y, w: k.w, h: k.h };
  const { widths: _widths, ...rest } = layout;
  return {
    ...rest,
    id,
    name,
    keys: [...layout.keys],
    ...(g.keys.length ? { placements } : {}),
    ...(layout.labels ? { labels: { ...layout.labels } } : {}),
    mouse: g.mouse
      ? { ...layout.mouse, x: g.mouse.x, y: g.mouse.y }
      : {
          buttons: layout.mouse.buttons,
          wheel: layout.mouse.wheel,
          movement: layout.mouse.movement,
        },
  };
}

/** Every key with a standard keyboard position, in keyboard order (rows, then left to right). */
export function standardKeys(): KeyId[] {
  return [...GEOMETRY.entries()].sort(([, a], [, b]) => a.y - b.y || a.x - b.x).map(([key]) => key);
}
