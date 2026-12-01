import { type InputEvent, parseInputEvent } from "./events";
import { type Layout, parseLayout } from "./layout";

/** Default agent port. Override with SIO_PORT. */
export const DEFAULT_AGENT_PORT = 4646;

/** WebSocket path. The layout is chosen with `?layout=<id>`. */
export const WS_PATH = "/ws";

/** Messages the agent sends to the overlay. */
export type ServerMessage =
  | { type: "hello"; agentVersion: string; layout: Layout }
  | { type: "input"; events: InputEvent[] }
  | { type: "error"; message: string };

/**
 * Parses a message from the agent. Returns null for malformed JSON or unknown message types,
 * and drops unknown or malformed events, so a newer agent never breaks an older page.
 */
export function parseServerMessage(text: string): ServerMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case "hello": {
      const layout = parseLayout(r.layout);
      if (!layout) return null;
      return {
        type: "hello",
        agentVersion: typeof r.agentVersion === "string" ? r.agentVersion : "unknown",
        layout,
      };
    }
    case "input": {
      if (!Array.isArray(r.events)) return null;
      const events = r.events.map(parseInputEvent).filter((e): e is InputEvent => e !== null);
      return { type: "input", events };
    }
    case "error":
      return {
        type: "error",
        message: typeof r.message === "string" ? r.message : "Unknown error",
      };
    default:
      return null;
  }
}
