import { describe, expect, it } from "vitest";
import { getPreset, keyRect, MOUSE_SIZE, placeLayout, PRESETS, type Layout } from "../src/index";

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("key geometry", () => {
  it("places every preset key", () => {
    for (const p of PRESETS) for (const k of p.keys) expect(keyRect(k), k).toBeDefined();
  });

  it("has no overlapping keys on the full keyboard", () => {
    const keys = placeLayout(getPreset("keyboard")!).keys;
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        expect(overlaps(keys[i]!, keys[j]!), `${keys[i]!.key} / ${keys[j]!.key}`).toBe(false);
      }
    }
  });

  it("puts the main rows at standard widths", () => {
    // Every main row of an ANSI board is 15 units wide.
    for (const last of ["Backspace", "Backslash", "Enter", "ShiftRight", "ControlRight"]) {
      const r = keyRect(last)!;
      expect(r.x + r.w, last).toBe(15);
    }
  });
});

describe("placeLayout", () => {
  it("shifts keys to start at 0,0 and puts the mouse to the right", () => {
    const g = placeLayout(getPreset("wasd")!);
    expect(Math.min(...g.keys.map((k) => k.x))).toBe(0);
    expect(Math.min(...g.keys.map((k) => k.y))).toBe(0);
    const keysRight = Math.max(...g.keys.map((k) => k.x + k.w));
    expect(g.mouse).toMatchObject({ x: keysRight + 0.5, ...MOUSE_SIZE });
    expect(g.width).toBe(keysRight + 0.5 + MOUSE_SIZE.w);
  });

  it("lays out a mouse-only layout as just the mouse", () => {
    const g = placeLayout(getPreset("mouse")!);
    expect(g.keys).toEqual([]);
    expect(g.mouse).toEqual({ x: 0, y: 0, ...MOUSE_SIZE });
    expect([g.width, g.height]).toEqual([MOUSE_SIZE.w, MOUSE_SIZE.h]);
  });

  it("shows keys with no standard position in a row underneath", () => {
    const layout: Layout = {
      id: "t",
      name: "t",
      keys: ["KeyW", "F13", "LaunchMail"],
      mouse: { buttons: false, wheel: false, movement: false },
    };
    const g = placeLayout(layout);
    expect(g.mouse).toBeNull();
    expect(g.keys.map((k) => [k.key, k.x, k.y])).toEqual([
      ["KeyW", 0, 0],
      ["F13", 0, 1.5],
      ["LaunchMail", 1, 1.5],
    ]);
    expect(g.height).toBe(2.5);
  });
});
