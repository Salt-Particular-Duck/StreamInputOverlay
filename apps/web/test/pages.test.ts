import { basename } from "node:path";
import { getPreset } from "@sio/core";
import { describe, expect, it } from "vitest";
import { overlaySizePx } from "../src/overlay-view";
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
