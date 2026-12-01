import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  getPreset,
  MAX_LAYOUT_KEYS,
  parseLayout,
  parseTheme,
  parseThemeFile,
  placeLayout,
  THEME_PRESETS,
  themeVars,
  toEditable,
  toThemeFile,
  type Layout,
} from "../src/index";

describe("parseTheme", () => {
  it("fills missing values from the default", () => {
    expect(parseTheme(undefined)).toEqual(DEFAULT_THEME);
    expect(parseTheme({ keyBg: "#112233" })).toEqual({ ...DEFAULT_THEME, keyBg: "#112233" });
  });

  it("only accepts hex colours, so no CSS can be injected", () => {
    const t = parseTheme({
      keyBg: "red; background-image: url(https://evil.example/x)",
      keyText: "var(--x)",
      keyBorder: "#ABCDEF80",
      glow: "#zzzzzz",
    });
    expect(t.keyBg).toBe(DEFAULT_THEME.keyBg);
    expect(t.keyText).toBe(DEFAULT_THEME.keyText);
    expect(t.keyBorder).toBe("#abcdef80");
    expect(t.glow).toBe(DEFAULT_THEME.glow);
    expect(parseTheme({ glow: null }).glow).toBeNull();
  });

  it("clamps numbers and only allows listed fonts", () => {
    const t = parseTheme({ radius: 9, fontSize: -1, pressMs: 1e9, font: "Comic Sans; x" });
    expect(t.radius).toBe(0.5);
    expect(t.fontSize).toBe(0.15);
    expect(t.pressMs).toBe(1000);
    expect(t.font).toBe(DEFAULT_THEME.font);
  });

  it("every theme preset is already valid", () => {
    for (const p of THEME_PRESETS) expect(parseTheme(p.theme)).toEqual(p.theme);
  });

  it("maps to CSS custom properties", () => {
    const vars = themeVars({ ...DEFAULT_THEME, glow: null, bold: false });
    expect(vars["--key-glow-down"]).toBe("none");
    expect(vars["--key-font-weight"]).toBe("400");
    expect(vars["--key-bg"]).toBe(DEFAULT_THEME.keyBg);
  });

  it("round-trips through a theme file and rejects other files", () => {
    const file = JSON.parse(JSON.stringify(toThemeFile("Mine", DEFAULT_THEME)));
    expect(parseThemeFile(file)).toEqual({ name: "Mine", theme: DEFAULT_THEME });
    expect(parseThemeFile({ id: "wasd", keys: [] })).toBeNull();
  });
});

describe("parseLayout (customization fields)", () => {
  const base = { id: "my-layout", keys: ["KeyW", "KeyA"], mouse: { buttons: true } };

  it("requires a safe id", () => {
    for (const id of ["", "My Layout", "../x", "a".repeat(41), "-x", "x/y"]) {
      expect(parseLayout({ ...base, id }), id).toBeNull();
    }
    expect(parseLayout(base)?.id).toBe("my-layout");
  });

  it("keeps valid placements, labels and mouse position for shown keys only", () => {
    const l = parseLayout({
      ...base,
      placements: {
        KeyW: { x: 1, y: 0, w: 1, h: 1 },
        KeyA: { x: 0, y: 1, w: 99, h: 1 }, // too wide
        KeyZ: { x: 0, y: 0, w: 1, h: 1 }, // not shown
      },
      labels: { KeyW: "  Fwd\u0007  ", KeyA: "", KeyZ: "nope" },
      mouse: { buttons: true, x: 4, y: 0 },
      unit: 64.4,
    })!;
    expect(l.placements).toEqual({ KeyW: { x: 1, y: 0, w: 1, h: 1 } });
    expect(l.labels).toEqual({ KeyW: "Fwd" });
    expect(l.mouse).toEqual({ buttons: true, wheel: false, movement: false, x: 4, y: 0 });
    expect(l.unit).toBe(64);
    expect(l.theme).toBeUndefined();
  });

  it("drops bad key ids, caps the key count and label length", () => {
    const many = Array.from({ length: 300 }, (_, i) => `Key${i}`);
    const l = parseLayout({
      ...base,
      keys: ["KeyW", "<img>", "Key W", ...many],
      labels: { KeyW: "a very long label indeed" },
    })!;
    expect(l.keys).toHaveLength(MAX_LAYOUT_KEYS);
    expect(l.keys).not.toContain("<img>");
    expect(l.labels?.KeyW).toHaveLength(12);
  });

  it("ignores an out-of-range unit and parses a theme", () => {
    const l = parseLayout({ ...base, unit: 5000, theme: { keyBg: "#000000" } })!;
    expect(l.unit).toBeUndefined();
    expect(l.theme?.keyBg).toBe("#000000");
  });
});

describe("free placement", () => {
  it("uses custom placements and a fixed mouse position", () => {
    const layout: Layout = {
      id: "free",
      name: "Free",
      keys: ["KeyW", "Space"],
      placements: { KeyW: { x: 3, y: 2, w: 1, h: 1 }, Space: { x: 2, y: 3, w: 3, h: 1 } },
      mouse: { buttons: true, wheel: false, movement: false, x: 6, y: 2 },
    };
    const g = placeLayout(layout);
    expect(g.keys).toEqual([
      { key: "KeyW", x: 1, y: 0, w: 1, h: 1 },
      { key: "Space", x: 0, y: 1, w: 3, h: 1 },
    ]);
    expect(g.mouse).toMatchObject({ x: 4, y: 0 });
    expect(g.width).toBe(4 + 2.5);
  });

  it("toEditable keeps a preset looking exactly the same", () => {
    for (const id of ["wasd", "keyboard", "mouse"]) {
      const preset = getPreset(id)!;
      const editable = toEditable(preset, "copy", "Copy");
      expect(editable.id).toBe("copy");
      expect(editable.widths).toBeUndefined();
      expect(Object.keys(editable.placements ?? {})).toHaveLength(preset.keys.length);
      expect(placeLayout(editable)).toEqual(placeLayout(preset));
      // and it survives a save/load round trip
      expect(parseLayout(JSON.parse(JSON.stringify(editable)))).toEqual(editable);
    }
  });
});
