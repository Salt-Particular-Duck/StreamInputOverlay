import { describe, expect, it } from "vitest";
import {
  buildKeymap,
  convertButton,
  convertKey,
  convertWheel,
  createMovementTracker,
  MAX_MOVE_STEP,
} from "../src/uiohook";

// A slice of uiohook-napi's UiohookKey table, so the native module is never loaded in tests.
const UIOHOOK_KEYS = {
  A: 30,
  W: 17,
  1: 2,
  0: 11,
  F5: 63,
  Space: 57,
  Ctrl: 29,
  CtrlRight: 3613,
  Shift: 42,
  Meta: 3675,
  Semicolon: 39,
  Numpad7: 71,
  NumpadHome: 60999,
  NumpadEnter: 3612,
};

describe("buildKeymap", () => {
  const map = buildKeymap(UIOHOOK_KEYS);

  it("maps to W3C KeyboardEvent.code names", () => {
    expect(map.get(30)).toBe("KeyA");
    expect(map.get(17)).toBe("KeyW");
    expect(map.get(2)).toBe("Digit1");
    expect(map.get(11)).toBe("Digit0");
    expect(map.get(63)).toBe("F5");
    expect(map.get(57)).toBe("Space");
    expect(map.get(29)).toBe("ControlLeft");
    expect(map.get(3613)).toBe("ControlRight");
    expect(map.get(42)).toBe("ShiftLeft");
    expect(map.get(3675)).toBe("MetaLeft");
    expect(map.get(39)).toBe("Semicolon");
    expect(map.get(3612)).toBe("NumpadEnter");
  });

  it("shows numpad navigation keys as their numpad key", () => {
    expect(map.get(60999)).toBe("Numpad7");
  });
});

describe("convert", () => {
  const map = buildKeymap(UIOHOOK_KEYS);

  it("converts known keys and drops unknown keycodes", () => {
    expect(convertKey(map, { keycode: 17 }, true, 5)).toEqual({
      kind: "key",
      key: "KeyW",
      down: true,
      t: 5,
    });
    expect(convertKey(map, { keycode: 99999 }, true, 5)).toBeNull();
  });

  it("converts mouse buttons and drops unknown ones", () => {
    expect(convertButton({ button: 1, x: 0, y: 0 }, true, 1)?.button).toBe("left");
    expect(convertButton({ button: 2, x: 0, y: 0 }, true, 1)?.button).toBe("right");
    expect(convertButton({ button: 5, x: 0, y: 0 }, false, 1)?.button).toBe("forward");
    expect(convertButton({ button: 9, x: 0, y: 0 }, true, 1)).toBeNull();
    expect(convertButton({ button: "x", x: 0, y: 0 }, true, 1)).toBeNull();
  });

  it("converts the wheel to one notch per event", () => {
    expect(convertWheel({ direction: 3, rotation: 3 }, 1)).toEqual({
      kind: "wheel",
      dx: 0,
      dy: 1,
      t: 1,
    });
    expect(convertWheel({ direction: 3, rotation: -1 }, 1)).toEqual({
      kind: "wheel",
      dx: 0,
      dy: -1,
      t: 1,
    });
    expect(convertWheel({ direction: 4, rotation: 1 }, 1)).toEqual({
      kind: "wheel",
      dx: 1,
      dy: 0,
      t: 1,
    });
    expect(convertWheel({ direction: 3, rotation: 0 }, 1)).toBeNull();
    expect(convertWheel({ direction: 7, rotation: 1 }, 1)).toBeNull();
  });
});

describe("createMovementTracker", () => {
  it("turns cursor positions into movement, never positions", () => {
    const track = createMovementTracker();
    expect(track(500, 300, 1)).toBeNull(); // first event only sets the start
    expect(track(510, 295, 2)).toEqual({ kind: "move", dx: 10, dy: -5, t: 2 });
    expect(track(510, 295, 3)).toBeNull(); // no movement
    expect(track(500, 300, 4)).toEqual({ kind: "move", dx: -10, dy: 5, t: 4 });
  });

  it("drops impossible jumps, such as a cursor teleported across screens", () => {
    const track = createMovementTracker();
    track(0, 0, 1);
    expect(track(MAX_MOVE_STEP + 1, 0, 2)).toBeNull();
    expect(track(MAX_MOVE_STEP + 5, 3, 3)).toEqual({ kind: "move", dx: 4, dy: 3, t: 3 });
  });
});
