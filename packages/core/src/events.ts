/**
 * Input events as they travel from the agent to the overlay.
 *
 * Keys are identified by W3C `KeyboardEvent.code` names ("KeyW", "ShiftLeft",
 * "Digit1"), never by the character typed, so no text can be rebuilt from a
 * stream of events. Modifier state is deliberately not included.
 */

/** A W3C `KeyboardEvent.code` name. Open-ended: unknown names are kept as-is. */
export type KeyId = string;

export type MouseButton = "left" | "right" | "middle" | "back" | "forward";

export const MOUSE_BUTTONS: readonly MouseButton[] = ["left", "right", "middle", "back", "forward"];

export type InputEvent =
  | { kind: "key"; key: KeyId; down: boolean; t: number }
  | { kind: "button"; button: MouseButton; down: boolean; t: number }
  /** One wheel notch. `dy` > 0 scrolls down, `dx` > 0 scrolls right. */
  | { kind: "wheel"; dx: number; dy: number; t: number }
  /**
   * Mouse movement since the last move event (`dx` > 0 is right, `dy` > 0 is down): raw mouse
   * counts, or screen pixels when the agent falls back to following the cursor. Never the
   * cursor's position. Only sent when a layout shows movement.
   */
  | { kind: "move"; dx: number; dy: number; t: number };

export type InputEventKind = InputEvent["kind"];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Validates one event from untrusted JSON. Returns null for anything malformed or unknown. */
export function parseInputEvent(raw: unknown): InputEvent | null {
  if (!isObj(raw) || !isNum(raw.t)) return null;
  const t = raw.t;
  switch (raw.kind) {
    case "key":
      if (typeof raw.key !== "string" || raw.key === "" || typeof raw.down !== "boolean") {
        return null;
      }
      return { kind: "key", key: raw.key, down: raw.down, t };
    case "button":
      if (!MOUSE_BUTTONS.includes(raw.button as MouseButton) || typeof raw.down !== "boolean") {
        return null;
      }
      return { kind: "button", button: raw.button as MouseButton, down: raw.down, t };
    case "wheel":
      if (!isNum(raw.dx) || !isNum(raw.dy)) return null;
      return { kind: "wheel", dx: raw.dx, dy: raw.dy, t };
    case "move":
      if (!isNum(raw.dx) || !isNum(raw.dy)) return null;
      return { kind: "move", dx: raw.dx, dy: raw.dy, t };
    default:
      return null;
  }
}
