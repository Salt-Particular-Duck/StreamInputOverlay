/**
 * Draws a layout's keys and mouse, and lights them up as input arrives.
 * Holds only what is pressed right now; nothing is kept once a key is released.
 */
import {
  DEFAULT_THEME,
  DEFAULT_UNIT_PX,
  type InputEvent,
  keyLabel,
  type KeyRect,
  type Layout,
  placeLayout,
  type Theme,
  themeVars,
} from "@sio/core";

/** Space between keys, as a fraction of a key unit. */
export const GAP = 0.1;
/** Space around the whole overlay, in pixels. */
export const OVERLAY_PADDING_PX = 8;
/** How long a wheel notch stays lit. */
const WHEEL_FLASH_MS = 150;
/** How long the movement indicator holds its direction after the mouse stops. */
const MOVE_HOLD_MS = 220;
/** Movement per message (about one frame) that tilts the indicator all the way, in pixels. */
export const FULL_TILT_PX = 24;

/**
 * Where the movement indicator's dot points for one frame of movement: a direction scaled by
 * speed, each axis in -1..1 (1 = fully tilted right or down).
 */
export function tiltFor(dx: number, dy: number): { x: number; y: number } {
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x: 0, y: 0 };
  const amount = Math.min(1, dist / FULL_TILT_PX);
  // A gentle curve so slow movement still shows clearly.
  const shown = Math.sqrt(amount);
  return { x: (dx / dist) * shown, y: (dy / dist) * shown };
}

/**
 * The angle equal to `angle` (radians, mod 2π) that is nearest to `prev`, so an animated turn
 * from one direction to the next always takes the short way round.
 */
export function nearestAngle(prev: number, angle: number): number {
  const turn = 2 * Math.PI;
  return angle + turn * Math.round((prev - angle) / turn);
}

export interface OverlayView {
  handle(event: InputEvent): void;
  /** Releases everything, for example when the connection drops. */
  releaseAll(): void;
  /** Overlay size in pixels, padding included. */
  width: number;
  height: number;
}

/** Pixels per key unit for a layout. */
export const unitOf = (layout: Layout) => layout.unit ?? DEFAULT_UNIT_PX;

/** The label drawn on a key: its custom label, or the standard one. */
export const labelOf = (layout: Layout, key: string) => layout.labels?.[key] ?? keyLabel(key);

/** Sets a theme's CSS custom properties on an element. Values are validated by parseTheme. */
export function applyTheme(el: HTMLElement, theme: Theme = DEFAULT_THEME) {
  for (const [name, value] of Object.entries(themeVars(theme))) el.style.setProperty(name, value);
}

/** Overlay size in pixels for a layout. Shown on the start page for the OBS source size. */
export function overlaySizePx(layout: Layout, unit = unitOf(layout)) {
  const g = placeLayout(layout);
  const size = (units: number) =>
    Math.ceil(Math.max(0, units * unit - GAP * unit)) + 2 * OVERLAY_PADDING_PX;
  return { width: size(g.width), height: size(g.height) };
}

function el(className: string, parent: HTMLElement, text?: string): HTMLElement {
  const e = document.createElement("div");
  e.className = className;
  if (text) e.textContent = text;
  parent.append(e);
  return e;
}

function place(e: HTMLElement, r: KeyRect, unit: number) {
  e.style.left = `${r.x * unit}px`;
  e.style.top = `${r.y * unit}px`;
  e.style.width = `${r.w * unit - GAP * unit}px`;
  e.style.height = `${r.h * unit - GAP * unit}px`;
}

export function createOverlayView(
  container: HTMLElement,
  layout: Layout,
  unit = unitOf(layout),
): OverlayView {
  const g = placeLayout(layout);
  const parts = new Map<string, HTMLElement>();
  const wheelTimers = new Map<string, ReturnType<typeof setTimeout>>();

  container.replaceChildren();
  container.style.setProperty("--u", `${unit}px`);
  applyTheme(container, layout.theme);
  const stage = el("stage", container);
  stage.style.width = `${Math.max(0, g.width * unit - GAP * unit)}px`;
  stage.style.height = `${Math.max(0, g.height * unit - GAP * unit)}px`;

  for (const k of g.keys) {
    const key = el("key", stage);
    place(key, k, unit);
    const label = labelOf(layout, k.key);
    el(label.length > 3 ? "label small" : "label", key, label);
    key.title = k.key;
    parts.set(`key:${k.key}`, key);
  }

  let pad: HTMLElement | undefined;
  if (g.mouse) {
    const mouse = el("mouse", stage);
    place(mouse, g.mouse, unit);
    if (layout.mouse.buttons) {
      parts.set("button:left", el("mbtn left", mouse));
      parts.set("button:right", el("mbtn right", mouse));
      parts.set("button:back", el("mbtn side back", mouse));
      parts.set("button:forward", el("mbtn side forward", mouse));
    }
    const wheel = el("wheel", mouse);
    if (layout.mouse.buttons) parts.set("button:middle", wheel);
    if (layout.mouse.wheel) {
      parts.set("wheel:up", el("notch notch-up", wheel));
      parts.set("wheel:down", el("notch notch-down", wheel));
    }
    if (layout.mouse.movement) {
      pad = el("pad", mouse);
      el("beam", pad);
      el("stick", pad);
    }
  }

  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  // Kept between moves: when the mouse stops, the dot slides back along its last direction.
  let angle = 0;
  const tilt = (x: number, y: number) => {
    if (!pad) return;
    const len = Math.min(1, Math.hypot(x, y));
    if (len > 0) angle = nearestAngle(angle, Math.atan2(y, x));
    pad.style.setProperty("--angle", angle.toFixed(4));
    pad.style.setProperty("--len", len.toFixed(3));
    pad.classList.toggle("active", len > 0);
  };
  const showMove = (dx: number, dy: number) => {
    const t = tiltFor(dx, dy);
    tilt(t.x, t.y);
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => tilt(0, 0), MOVE_HOLD_MS);
  };

  const setDown = (id: string, down: boolean) => parts.get(id)?.classList.toggle("down", down);

  const flash = (id: string) => {
    setDown(id, true);
    clearTimeout(wheelTimers.get(id));
    wheelTimers.set(
      id,
      setTimeout(() => setDown(id, false), WHEEL_FLASH_MS),
    );
  };

  return {
    width: overlaySizePx(layout, unit).width,
    height: overlaySizePx(layout, unit).height,
    handle(e) {
      if (e.kind === "key") setDown(`key:${e.key}`, e.down);
      else if (e.kind === "button") setDown(`button:${e.button}`, e.down);
      else if (e.kind === "wheel" && e.dy !== 0) flash(e.dy < 0 ? "wheel:up" : "wheel:down");
      else if (e.kind === "move") showMove(e.dx, e.dy);
    },
    releaseAll() {
      clearTimeout(moveTimer);
      tilt(0, 0);
      for (const t of wheelTimers.values()) clearTimeout(t);
      wheelTimers.clear();
      for (const p of parts.values()) p.classList.remove("down");
    },
  };
}
