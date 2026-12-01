import type { KeyId, MouseButton } from "./events";

/** Short display labels for key IDs. Keys not listed fall back to a label derived from the ID. */
const LABELS: Record<string, string> = {
  Escape: "Esc",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  Backspace: "Bksp",
  Tab: "Tab",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  CapsLock: "Caps",
  Semicolon: ";",
  Quote: "'",
  Enter: "Enter",
  ShiftLeft: "Shift",
  ShiftRight: "Shift",
  Comma: ",",
  Period: ".",
  Slash: "/",
  ControlLeft: "Ctrl",
  ControlRight: "Ctrl",
  MetaLeft: "Win",
  MetaRight: "Win",
  AltLeft: "Alt",
  AltRight: "Alt",
  Space: "Space",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Insert: "Ins",
  Delete: "Del",
  Home: "Home",
  End: "End",
  PageUp: "PgUp",
  PageDown: "PgDn",
  PrintScreen: "PrtSc",
  ScrollLock: "ScrLk",
  NumLock: "Num",
  NumpadDivide: "/",
  NumpadMultiply: "*",
  NumpadSubtract: "-",
  NumpadAdd: "+",
  NumpadDecimal: ".",
  NumpadEnter: "Enter",
};

export function keyLabel(key: KeyId): string {
  const label = LABELS[key];
  if (label) return label;
  const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(key);
  return m?.[1] ?? key;
}

const BUTTON_LABELS: Record<MouseButton, string> = {
  left: "LMB",
  right: "RMB",
  middle: "MMB",
  back: "M4",
  forward: "M5",
};

export const buttonLabel = (button: MouseButton): string => BUTTON_LABELS[button];
