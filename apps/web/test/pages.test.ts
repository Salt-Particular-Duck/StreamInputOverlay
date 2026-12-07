import { basename } from "node:path";
import { getPreset } from "@sio/core";
import { describe, expect, it } from "vitest";
import { FULL_TILT_PX, nearestAngle, overlaySizePx, tiltFor } from "../src/overlay-view";
import { SHIPPED_PAGES } from "../vite.config";

describe("build", () => {
  it("ships the start page, overlay and editor, never the debug page", () => {
    const files = Object.values(SHIPPED_PAGES).map((p) => basename(p));
    expect(files.sort()).toEqual(["editor.html", "index.html", "overlay.html"]);
    expect(files).not.toContain("debug.html");
  });
});

describe("overlaySizePx", () => {
  it("sizes the WASD overlay from its keys and mouse", () => {
    // WASD: keys 6.75u wide (G and the 3u space bar end at 6.75u) x 6.5u tall, then 0.5u gap + 2.5u mouse = 9.75u.
    // At 48px per unit minus one 0.1u gap, plus 8px padding each side.
    expect(overlaySizePx(getPreset("wasd")!)).toEqual({ width: 480, height: 324 });
  });

  it("sizes the mouse-only overlay", () => {
    expect(overlaySizePx(getPreset("mouse")!)).toEqual({ width: 132, height: 204 });
  });
});

describe("tiltFor", () => {
  it("points the way the mouse moves, scaled by speed", () => {
    expect(tiltFor(0, 0)).toEqual({ x: 0, y: 0 });
    expect(tiltFor(FULL_TILT_PX, 0)).toEqual({ x: 1, y: 0 });
    expect(tiltFor(0, -FULL_TILT_PX * 5)).toEqual({ x: 0, y: -1 }); // capped
    const slow = tiltFor(FULL_TILT_PX / 4, 0);
    expect(slow.x).toBeCloseTo(0.5); // slow movement still shows clearly
    const diag = tiltFor(-10, 10);
    expect(diag.x).toBeLessThan(0);
    expect(diag.y).toBeCloseTo(-diag.x);
    expect(Math.hypot(diag.x, diag.y)).toBeLessThanOrEqual(1);
  });
});

describe("nearestAngle", () => {
  it("turns the short way round", () => {
    expect(nearestAngle(0, 1)).toBeCloseTo(1);
    // Just past -π, seen from just under π: continue to just over π rather than spinning back.
    expect(nearestAngle(3, -3)).toBeCloseTo(2 * Math.PI - 3);
    expect(nearestAngle(-3, 3)).toBeCloseTo(3 - 2 * Math.PI);
    // Many turns in: stays near where it was.
    expect(nearestAngle(20 * Math.PI + 0.1, 0.2)).toBeCloseTo(20 * Math.PI + 0.2);
  });
});
