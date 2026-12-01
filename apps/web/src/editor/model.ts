/**
 * Editing operations on a layout. Pure functions: each returns a new layout, so the editor can
 * keep history simple and tests need no DOM. Layouts being edited always have an explicit
 * placement for every key (see toEditable).
 */
import {
  getPreset,
  type KeyId,
  keyRect,
  type Layout,
  LAYOUT_ID_PATTERN,
  MAX_LABEL_LENGTH,
  MAX_LAYOUT_KEYS,
  MOUSE_SIZE,
  placeLayout,
  type Rect,
  toEditable,
} from "@sio/core";

/** Grid step for moving and resizing, in key units. */
export const SNAP = 0.25;
/** Largest coordinate a key may be dragged to, in key units. */
export const MAX_COORD = 60;

export const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** "My WASD layout!" → "my-wasd-layout" */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // drop accents: "ü" → "u"
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/, "");
  return LAYOUT_ID_PATTERN.test(slug) ? slug : "layout";
}

/** An id based on `base` that is not in `taken`: base, base-2, base-3, ... */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) {
    const id = `${base.slice(0, 36)}-${i}`;
    if (!used.has(id)) return id;
  }
}

/** A new editable layout copied from a preset (or WASD), with a name and id that are free. */
export function newLayout(fromPresetId: string | null, taken: Iterable<string>): Layout {
  const preset = (fromPresetId && getPreset(fromPresetId)) || getPreset("wasd")!;
  const name = `My ${preset.name}`;
  return toEditable(preset, uniqueId(slugify(name), taken), name);
}

const rectOf = (layout: Layout, key: KeyId): Rect =>
  layout.placements?.[key] ?? { ...(keyRect(key) ?? { x: 0, y: 0, w: 1, h: 1 }) };

function withPlacement(layout: Layout, key: KeyId, rect: Rect): Layout {
  return { ...layout, placements: { ...layout.placements, [key]: rect } };
}

export function moveKey(layout: Layout, key: KeyId, x: number, y: number): Layout {
  const r = rectOf(layout, key);
  return withPlacement(layout, key, {
    ...r,
    x: clamp(snap(x), 0, MAX_COORD),
    y: clamp(snap(y), 0, MAX_COORD),
  });
}

export function resizeKey(layout: Layout, key: KeyId, w: number, h: number): Layout {
  const r = rectOf(layout, key);
  return withPlacement(layout, key, {
    ...r,
    w: clamp(snap(w), 0.5, 10),
    h: clamp(snap(h), 0.5, 10),
  });
}

export function moveMouse(layout: Layout, x: number, y: number): Layout {
  return {
    ...layout,
    mouse: { ...layout.mouse, x: clamp(snap(x), 0, MAX_COORD), y: clamp(snap(y), 0, MAX_COORD) },
  };
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Rectangles currently taken by keys and the mouse, in editing coordinates. */
function occupied(layout: Layout): Rect[] {
  const rects = layout.keys.map((k) => rectOf(layout, k));
  if (layout.mouse.x !== undefined && layout.mouse.y !== undefined) {
    rects.push({ x: layout.mouse.x, y: layout.mouse.y, ...MOUSE_SIZE });
  }
  return rects;
}

/**
 * Adds a key. It goes to its standard keyboard position if that spot is free, otherwise to the
 * first free spot in a row under everything else. Returns the layout unchanged if the key is
 * already shown or the layout is full.
 */
export function addKey(layout: Layout, key: KeyId): Layout {
  if (layout.keys.includes(key) || layout.keys.length >= MAX_LAYOUT_KEYS) return layout;
  const taken = occupied(layout);
  const standard = keyRect(key);
  let rect: Rect;
  if (standard && !taken.some((t) => overlaps(t, standard))) {
    rect = { ...standard };
  } else {
    const w = standard?.w ?? 1;
    const bottom = taken.length ? Math.max(...taken.map((t) => t.y + t.h)) : 0;
    const y = taken.length ? snap(bottom + 0.25) : 0;
    let x = 0;
    while (taken.some((t) => overlaps(t, { x, y, w, h: 1 }))) x += 1;
    rect = { x, y, w, h: 1 };
  }
  return withPlacement({ ...layout, keys: [...layout.keys, key] }, key, rect);
}

export function removeKey(layout: Layout, key: KeyId): Layout {
  const { [key]: _p, ...placements } = layout.placements ?? {};
  const { [key]: _l, ...labels } = layout.labels ?? {};
  const { [key]: _w, ...widths } = layout.widths ?? {};
  return {
    ...layout,
    keys: layout.keys.filter((k) => k !== key),
    placements,
    labels,
    widths,
  };
}

export function setLabel(layout: Layout, key: KeyId, label: string): Layout {
  const { [key]: _old, ...labels } = layout.labels ?? {};
  const clean = [...label.replace(/[\u0000-\u001f\u007f]/g, "")]
    .slice(0, MAX_LABEL_LENGTH)
    .join("");
  return { ...layout, labels: clean.trim() ? { ...labels, [key]: clean } : labels };
}

/**
 * Shifts everything so the top-left item sits at 0,0 and drops empty maps, ready to save.
 * The overlay looks the same; only the stored numbers change.
 */
export function normalize(layout: Layout): Layout {
  const g = placeLayout(layout);
  const placements: Record<KeyId, Rect> = {};
  for (const k of g.keys) placements[k.key] = { x: k.x, y: k.y, w: k.w, h: k.h };
  const { widths: _w, placements: _p, labels, ...rest } = layout;
  const mouse = { ...layout.mouse };
  if (g.mouse && mouse.x !== undefined) {
    mouse.x = g.mouse.x;
    mouse.y = g.mouse.y;
  }
  return {
    ...rest,
    ...(g.keys.length ? { placements } : {}),
    ...(labels && Object.keys(labels).length ? { labels } : {}),
    mouse,
  };
}

/** "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa" → an opaque colour for <input type=color> + alpha. */
export function splitColor(hex: string): { rgb: string; alpha: number } {
  let h = hex.replace("#", "");
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
  const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { rgb: `#${h.slice(0, 6).toLowerCase()}`, alpha: Math.round(alpha * 100) / 100 };
}

export function joinColor(rgb: string, alpha: number): string {
  const a = Math.round(clamp(alpha, 0, 1) * 255);
  return a === 255 ? rgb.toLowerCase() : `${rgb.toLowerCase()}${a.toString(16).padStart(2, "0")}`;
}
