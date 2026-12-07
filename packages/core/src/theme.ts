/**
 * How an overlay looks. Every value is validated on parse: colours are hex only, the font comes
 * from a fixed list and numbers are clamped, so a layout file can never inject CSS.
 */

export interface Theme {
  keyBg: string;
  keyBorder: string;
  keyText: string;
  keyBgDown: string;
  keyBorderDown: string;
  keyTextDown: string;
  /** Glow around pressed keys, or null for none. */
  glow: string | null;
  /** Corner radius as a fraction of one key unit (0 = square, 0.5 = round). */
  radius: number;
  font: FontId;
  /** Label size as a fraction of one key unit. */
  fontSize: number;
  bold: boolean;
  /** Press and release animation times in milliseconds. */
  pressMs: number;
  releaseMs: number;
}

export const FONTS = {
  system: '"Segoe UI", system-ui, sans-serif',
  rounded: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif',
  mono: '"Cascadia Mono", Consolas, ui-monospace, monospace',
  serif: 'Georgia, "Times New Roman", serif',
  condensed: 'Bahnschrift, "Arial Narrow", system-ui, sans-serif',
} as const;

export type FontId = keyof typeof FONTS;

export const FONT_NAMES: Record<FontId, string> = {
  system: "System",
  rounded: "Rounded",
  mono: "Monospace",
  serif: "Serif",
  condensed: "Condensed",
};

export const DEFAULT_THEME: Theme = {
  keyBg: "#14161cb8",
  keyBorder: "#ffffff24",
  keyText: "#ebeef2e6",
  keyBgDown: "#4da3ffe6",
  keyBorderDown: "#a0cdff",
  keyTextDown: "#ffffff",
  glow: "#4da3ff99",
  radius: 0.14,
  font: "system",
  fontSize: 0.34,
  bold: true,
  pressMs: 40,
  releaseMs: 160,
};

/** Ready-made themes offered by the editor. */
export const THEME_PRESETS: readonly { id: string; name: string; theme: Theme }[] = [
  { id: "default", name: "Midnight blue", theme: DEFAULT_THEME },
  {
    id: "light",
    name: "Light",
    theme: {
      ...DEFAULT_THEME,
      keyBg: "#f4f5f7e6",
      keyBorder: "#00000026",
      keyText: "#1c1f24",
      keyBgDown: "#1c1f24",
      keyBorderDown: "#1c1f24",
      keyTextDown: "#ffffff",
      glow: null,
    },
  },
  {
    id: "neon",
    name: "Neon",
    theme: {
      ...DEFAULT_THEME,
      keyBg: "#0a0a12cc",
      keyBorder: "#ff3df066",
      keyText: "#ffb8f8",
      keyBgDown: "#ff3df0",
      keyBorderDown: "#ffd6fb",
      keyTextDown: "#14001a",
      glow: "#ff3df0cc",
      radius: 0.22,
      font: "condensed",
    },
  },
  {
    // Burnt copper on black, sampled from NiXHeXTV's channel logo.
    id: "nix",
    name: "NiX Theme",
    theme: {
      ...DEFAULT_THEME,
      keyBg: "#0c0806e0",
      keyBorder: "#c1592e80",
      keyText: "#f0945c",
      keyBgDown: "#e8662e",
      keyBorderDown: "#ffb27a",
      keyTextDown: "#0a0604",
      glow: "#f07040cc",
      radius: 0.1,
      font: "condensed",
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    theme: {
      ...DEFAULT_THEME,
      keyBg: "#00000000",
      keyBorder: "#ffffff59",
      keyText: "#ffffffb3",
      keyBgDown: "#ffffff",
      keyBorderDown: "#ffffff",
      keyTextDown: "#000000",
      glow: null,
      radius: 0.5,
      bold: false,
    },
  },
];

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const color = (v: unknown, fallback: string) =>
  typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback;

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** Validates a theme from untrusted JSON. Missing or invalid values fall back to the default. */
export function parseTheme(raw: unknown): Theme {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_THEME;
  return {
    keyBg: color(r.keyBg, d.keyBg),
    keyBorder: color(r.keyBorder, d.keyBorder),
    keyText: color(r.keyText, d.keyText),
    keyBgDown: color(r.keyBgDown, d.keyBgDown),
    keyBorderDown: color(r.keyBorderDown, d.keyBorderDown),
    keyTextDown: color(r.keyTextDown, d.keyTextDown),
    glow: r.glow === null ? null : color(r.glow, d.glow ?? "#00000000"),
    radius: num(r.radius, 0, 0.5, d.radius),
    font: typeof r.font === "string" && r.font in FONTS ? (r.font as FontId) : d.font,
    fontSize: num(r.fontSize, 0.15, 0.6, d.fontSize),
    bold: typeof r.bold === "boolean" ? r.bold : d.bold,
    pressMs: Math.round(num(r.pressMs, 0, 1000, d.pressMs)),
    releaseMs: Math.round(num(r.releaseMs, 0, 2000, d.releaseMs)),
  };
}

/** CSS custom properties for a theme. Values are safe to set because parseTheme validated them. */
export function themeVars(theme: Theme): Record<string, string> {
  return {
    "--key-bg": theme.keyBg,
    "--key-border": theme.keyBorder,
    "--key-text": theme.keyText,
    "--key-bg-down": theme.keyBgDown,
    "--key-border-down": theme.keyBorderDown,
    "--key-text-down": theme.keyTextDown,
    "--key-glow-down": theme.glow ? `0 0 calc(var(--u) * 0.3) ${theme.glow}` : "none",
    "--key-radius": `calc(var(--u) * ${theme.radius})`,
    "--key-font": FONTS[theme.font],
    "--key-font-size": `calc(var(--u) * ${theme.fontSize})`,
    "--key-font-weight": theme.bold ? "600" : "400",
    "--press-ms": `${theme.pressMs}ms`,
    "--release-ms": `${theme.releaseMs}ms`,
  };
}

/** A theme as a standalone file, for export and import. */
export interface ThemeFile {
  type: "streaminputoverlay-theme";
  version: 1;
  name: string;
  theme: Theme;
}

export function toThemeFile(name: string, theme: Theme): ThemeFile {
  return { type: "streaminputoverlay-theme", version: 1, name, theme };
}

/** Reads an imported theme file. Returns null if it is not a theme file. */
export function parseThemeFile(raw: unknown): { name: string; theme: Theme } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.type !== "streaminputoverlay-theme") return null;
  return {
    name: typeof r.name === "string" ? r.name.slice(0, 60) : "Imported theme",
    theme: parseTheme(r.theme),
  };
}
