import { describe, expect, it } from "vitest";
import {
  getPreset,
  keyLabel,
  layoutShows,
  parseInputEvent,
  parseLayout,
  parseServerMessage,
  PRESETS,
  type InputEvent,
} from "../src/index";

describe("parseInputEvent", () => {
  it("accepts each known kind", () => {
    const events: InputEvent[] = [
      { kind: "key", key: "KeyW", down: true, t: 1 },
      { kind: "button", button: "left", down: false, t: 2 },
      { kind: "wheel", dx: 0, dy: 1, t: 3 },
      { kind: "move", dx: 10, dy: -20, t: 4 },
    ];
    for (const e of events) expect(parseInputEvent(e)).toEqual(e);
  });

  it("drops extra fields", () => {
    expect(parseInputEvent({ kind: "key", key: "KeyA", down: true, t: 1, char: "a" })).toEqual({
      kind: "key",
      key: "KeyA",
      down: true,
      t: 1,
    });
  });

  it("returns null for malformed or unknown events without throwing", () => {
    for (const bad of [
      null,
      42,
      "key",
      {},
      { kind: "key", key: "KeyA", down: true },
      { kind: "key", key: "", down: true, t: 1 },
      { kind: "button", button: "thumb9", down: true, t: 1 },
      { kind: "wheel", dx: "1", dy: 0, t: 1 },
      { kind: "move", dx: Number.NaN, dy: 0, t: 1 },
      { kind: "move", x: 10, y: 20, t: 1 }, // old absolute form: no longer accepted
      { kind: "gamepad", t: 1 },
    ]) {
      expect(parseInputEvent(bad)).toBeNull();
    }
  });
});

describe("parseServerMessage", () => {
  it("parses hello with its layout", () => {
    const layout = getPreset("wasd");
    const msg = parseServerMessage(JSON.stringify({ type: "hello", agentVersion: "1", layout }));
    expect(msg).toEqual({ type: "hello", agentVersion: "1", layout });
  });

  it("keeps valid events and drops unknown ones", () => {
    const msg = parseServerMessage(
      JSON.stringify({
        type: "input",
        events: [{ kind: "key", key: "KeyW", down: true, t: 1 }, { kind: "pen", t: 2 }, null],
      }),
    );
    expect(msg).toEqual({
      type: "input",
      events: [{ kind: "key", key: "KeyW", down: true, t: 1 }],
    });
  });

  it("returns null for bad JSON and unknown message types", () => {
    expect(parseServerMessage("{nope")).toBeNull();
    expect(parseServerMessage("null")).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: "future-thing" }))).toBeNull();
    expect(parseServerMessage(JSON.stringify({ type: "input", events: "x" }))).toBeNull();
  });
});

describe("layouts", () => {
  it("presets have unique ids and no duplicate keys", () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PRESETS) expect(new Set(p.keys).size).toBe(p.keys.length);
  });

  it("presets keep mouse movement off by default", () => {
    for (const p of PRESETS) expect(p.mouse.movement).toBe(false);
  });

  it("layoutShows only lets through what the layout displays", () => {
    const wasd = getPreset("wasd")!;
    expect(layoutShows(wasd, { kind: "key", key: "KeyW", down: true, t: 0 })).toBe(true);
    expect(layoutShows(wasd, { kind: "key", key: "KeyP", down: true, t: 0 })).toBe(false);
    expect(layoutShows(wasd, { kind: "button", button: "left", down: true, t: 0 })).toBe(true);
    expect(layoutShows(wasd, { kind: "move", dx: 1, dy: 0, t: 0 })).toBe(false);
    const mouse = getPreset("mouse")!;
    expect(layoutShows(mouse, { kind: "key", key: "KeyW", down: true, t: 0 })).toBe(false);
  });

  it("parseLayout ignores unknown settings and bad keys", () => {
    expect(
      parseLayout({
        id: "x",
        keys: ["KeyA", 5, "", "KeyA", "KeyB"],
        mouse: { buttons: true, movement: "yes" },
        futureSetting: { glow: 3 },
      }),
    ).toEqual({
      id: "x",
      name: "x",
      keys: ["KeyA", "KeyB"],
      mouse: { buttons: true, wheel: false, movement: false },
    });
    expect(
      parseLayout({ id: "w", keys: ["Space"], widths: { Space: 3, KeyA: "big", Tab: 99, F: -1 } })
        ?.widths,
    ).toEqual({ Space: 3 });
    expect(parseLayout({ name: "no id" })).toBeNull();
    expect(parseLayout("wasd")).toBeNull();
  });
});

describe("keyLabel", () => {
  it("labels common keys and falls back for unknown ones", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("Digit1")).toBe("1");
    expect(keyLabel("Numpad7")).toBe("7");
    expect(keyLabel("ShiftLeft")).toBe("Shift");
    expect(keyLabel("F5")).toBe("F5");
    expect(keyLabel("LaunchMail")).toBe("LaunchMail");
  });
});
