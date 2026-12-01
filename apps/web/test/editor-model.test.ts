import { getPreset, type Layout, parseLayout, placeLayout } from "@sio/core";
import { describe, expect, it } from "vitest";
import {
  addKey,
  joinColor,
  moveKey,
  moveMouse,
  newLayout,
  normalize,
  removeKey,
  resizeKey,
  setLabel,
  slugify,
  splitColor,
  uniqueId,
} from "../src/editor/model";

const wasd = () => newLayout("wasd", []);

describe("ids", () => {
  it("slugifies names into valid ids", () => {
    expect(slugify("My WASD layout!")).toBe("my-wasd-layout");
    expect(slugify("  Ünïcode  Keys ")).toBe("unicode-keys");
    expect(slugify("!!!")).toBe("layout");
    expect(slugify("x".repeat(80))).toHaveLength(32);
  });

  it("picks the first free id", () => {
    expect(uniqueId("mine", [])).toBe("mine");
    expect(uniqueId("mine", ["mine", "mine-2"])).toBe("mine-3");
  });

  it("starts new layouts from a preset with a free id", () => {
    const l = newLayout("keyboard", ["my-full-keyboard"]);
    expect(l.id).toBe("my-full-keyboard-2");
    expect(l.name).toBe("My Full keyboard");
    expect(placeLayout(l)).toEqual(placeLayout(getPreset("keyboard")!));
    expect(newLayout("nonsense", []).name).toBe("My WASD cluster");
  });
});

describe("editing", () => {
  it("moves keys on a quarter-unit grid within bounds", () => {
    const l = moveKey(wasd(), "KeyW", 3.13, -5);
    expect(l.placements?.KeyW).toMatchObject({ x: 3.25, y: 0 });
  });

  it("resizes within limits", () => {
    expect(resizeKey(wasd(), "Space", 20, 0.1).placements?.Space).toMatchObject({ w: 10, h: 0.5 });
  });

  it("adds a key at its standard spot when free, otherwise underneath", () => {
    // P's standard spot is free in the WASD layout.
    const withP = addKey(wasd(), "KeyP");
    expect(withP.placements?.KeyP).toMatchObject({ x: 10.5, y: 2.5, w: 1 });
    // Moving W away and re-adding W is a no-op: it is already shown.
    expect(addKey(withP, "KeyP")).toBe(withP);
    // An unknown key goes into a free row under everything.
    const withMail = addKey(wasd(), "LaunchMail");
    const bottom = Math.max(...wasd().keys.map((k) => wasd().placements![k]!.y + 1));
    expect(withMail.placements?.LaunchMail?.y).toBeGreaterThanOrEqual(bottom);
  });

  it("removes a key with its label and placement", () => {
    const l = removeKey(setLabel(wasd(), "KeyW", "Up"), "KeyW");
    expect(l.keys).not.toContain("KeyW");
    expect(l.placements?.KeyW).toBeUndefined();
    expect(l.labels?.KeyW).toBeUndefined();
  });

  it("sets and clears labels", () => {
    expect(setLabel(wasd(), "KeyW", "Forward!!!!!!!!").labels?.KeyW).toBe("Forward!!!!!");
    expect(setLabel(setLabel(wasd(), "KeyW", "Up"), "KeyW", "  ").labels?.KeyW).toBeUndefined();
  });

  it("normalize shifts to 0,0 without changing the look, and saves cleanly", () => {
    let l: Layout = moveKey(wasd(), "Escape", 5, 5);
    l = moveMouse(l, 20, 10);
    const n = normalize(l);
    expect(placeLayout(n)).toEqual(placeLayout(l));
    const xs = n.keys.map((k) => n.placements![k]!.x);
    expect(Math.min(...xs, n.mouse.x!)).toBe(0);
    expect(parseLayout(JSON.parse(JSON.stringify(n)))).toEqual(n);
  });
});

describe("colours", () => {
  it("splits and joins hex colours with alpha", () => {
    expect(splitColor("#4da3ffe6")).toEqual({ rgb: "#4da3ff", alpha: 0.9 });
    expect(splitColor("#FFF")).toEqual({ rgb: "#ffffff", alpha: 1 });
    expect(splitColor("#0008")).toEqual({ rgb: "#000000", alpha: 0.53 });
    expect(joinColor("#4DA3FF", 1)).toBe("#4da3ff");
    expect(joinColor("#4da3ff", 0.9)).toBe("#4da3ffe6");
    expect(joinColor("#000000", 0)).toBe("#00000000");
  });
});
