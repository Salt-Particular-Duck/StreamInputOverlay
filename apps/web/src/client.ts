import { parseServerMessage, type ServerMessage, WS_PATH } from "@sio/core";

export type ConnectionStatus = "connecting" | "open" | "closed";

export interface AgentConnection {
  close(): void;
}

/**
 * Connects to the agent's WebSocket for one layout and reconnects with backoff if the agent
 * restarts, so an OBS browser source never needs a manual refresh.
 */
export function connectAgent(
  layoutId: string,
  onMessage: (msg: ServerMessage) => void,
  onStatus: (status: ConnectionStatus) => void,
): AgentConnection {
  let ws: WebSocket | undefined;
  let retryMs = 500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}${WS_PATH}?layout=${encodeURIComponent(layoutId)}`;
    onStatus("connecting");
    ws = new WebSocket(url);
    ws.onopen = () => {
      retryMs = 500;
      onStatus("open");
    };
    ws.onmessage = (e) => {
      const msg = typeof e.data === "string" ? parseServerMessage(e.data) : null;
      if (msg) onMessage(msg);
    };
    ws.onclose = () => {
      onStatus("closed");
      if (closed) return;
      timer = setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 5000);
    };
  };
  open();

  return {
    close() {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
}
