import { DEFAULT_AGENT_PORT } from "@sio/core";

/** The agent only ever listens on loopback. */
export const AGENT_HOST = "127.0.0.1";

export const AGENT_VERSION = "0.3.0";

export const AGENT_NAME = "StreamInputOverlay";
/** Answers with the agent's name and version, so a second launch can find the first. */
export const AGENT_INFO_PATH = "/api/agent";

/** Port to listen on. Override with SIO_PORT. */
export function agentPort(): number {
  const n = Number(process.env.SIO_PORT);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : DEFAULT_AGENT_PORT;
}
