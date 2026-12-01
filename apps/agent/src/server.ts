/**
 * Local HTTP + WebSocket server. Serves the web pages and streams input to overlays on /ws.
 *
 * Privacy rules enforced here:
 * - Listens on 127.0.0.1 only, and rejects requests whose Host or Origin is not loopback
 *   (blocks other websites and DNS-rebinding pages from reading input).
 * - Each client gets only the events its layout shows; everything else is dropped.
 * - Events are never stored or logged.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { basename, extname, join, normalize, resolve, sep } from "node:path";
import {
  DEFAULT_LAYOUT_ID,
  getPreset,
  type InputEvent,
  type Layout,
  layoutShows,
  PRESETS,
  type ServerMessage,
  WS_PATH,
} from "@sio/core";
import { WebSocket, WebSocketServer } from "ws";
import { AGENT_HOST, AGENT_VERSION } from "./config";
import type { InputSource } from "./source";

/** Pointer movement is sent at most this often per client (about one frame at 60 fps). */
export const MOVE_INTERVAL_MS = 16;

/** Pages never served by the agent, even if present in the static folder. */
export const DEV_ONLY_PAGES = ["debug.html"];

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** True if the URL or host header names a loopback host. */
function isLoopback(hostOrUrl: string, isUrl: boolean): boolean {
  try {
    const url = new URL(isUrl ? hostOrUrl : `http://${hostOrUrl}`);
    return LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** Requests must come from a loopback page. A missing Origin means a non-browser local client. */
export function isAllowedRequest(req: IncomingMessage): boolean {
  const host = req.headers.host;
  if (!host || !isLoopback(host, false)) return false;
  const origin = req.headers.origin;
  return origin === undefined || isLoopback(origin, true);
}

export interface AgentServerOptions {
  port: number;
  source: InputSource;
  /** Built web pages (apps/web/dist). Without it only the API and WebSocket are served. */
  staticDir?: string;
}

export class AgentServer {
  private readonly http: Server;
  private readonly wss: WebSocketServer;
  private readonly opts: AgentServerOptions;

  constructor(opts: AgentServerOptions) {
    this.opts = opts;
    this.http = createServer((req, res) => void this.handleHttp(req, res));
    this.wss = new WebSocketServer({ noServer: true });
    this.http.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== WS_PATH || !isAllowedRequest(req)) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onClient(ws, url));
    });
  }

  listen(): Promise<number> {
    return new Promise((resolvePort, reject) => {
      this.http.once("error", reject);
      this.http.listen(this.opts.port, AGENT_HOST, () => {
        const addr = this.http.address();
        resolvePort(typeof addr === "object" && addr ? addr.port : this.opts.port);
      });
    });
  }

  close(): Promise<void> {
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    return new Promise((r) => this.http.close(() => r()));
  }

  private onClient(ws: WebSocket, url: URL) {
    const send = (msg: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    const layoutId = url.searchParams.get("layout") ?? DEFAULT_LAYOUT_ID;
    const layout = getPreset(layoutId);
    if (!layout) {
      send({ type: "error", message: `Unknown layout "${layoutId}"` });
      ws.close(4004, "unknown layout");
      return;
    }
    send({ type: "hello", agentVersion: AGENT_VERSION, layout });

    const unsubscribe = this.opts.source.onInput(createClientFilter(layout, send));
    ws.on("close", unsubscribe);
    ws.on("error", unsubscribe);
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse) {
    if (!isAllowedRequest(req)) {
      res.writeHead(403);
      return res.end();
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/api/layouts") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(PRESETS));
    }

    const dir = this.opts.staticDir;
    if (!dir) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Web pages not built. Run `npm run build`, or `npm run dev` for development.");
    }
    const root = resolve(dir);
    let file: string;
    try {
      file = normalize(join(root, decodeURIComponent(url.pathname)));
    } catch {
      res.writeHead(400);
      return res.end();
    }
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403);
      return res.end();
    }
    const st = await stat(file).catch(() => undefined);
    if (st?.isDirectory()) file = join(file, "index.html");
    else if (!st && !extname(file)) file = `${file}.html`;
    // The debug page lists raw events and is for `npm run dev` only. The build leaves it out;
    // this refuses it anyway in case a stale copy is left in the folder.
    const blocked = DEV_ONLY_PAGES.includes(basename(file).toLowerCase());
    if (blocked || !(await stat(file).catch(() => undefined))?.isFile()) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Not found");
    }
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  }
}

/**
 * Per-client filter: drops events the layout does not show, sends the rest at once, and
 * coalesces pointer movement to at most one message per MOVE_INTERVAL_MS.
 */
export function createClientFilter(layout: Layout, send: (msg: ServerMessage) => void) {
  let pendingMove: InputEvent | undefined;
  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  return (event: InputEvent) => {
    if (!layoutShows(layout, event)) return;
    if (event.kind !== "move") {
      send({ type: "input", events: [event] });
      return;
    }
    pendingMove = event;
    if (moveTimer) return;
    moveTimer = setTimeout(() => {
      moveTimer = undefined;
      if (pendingMove) send({ type: "input", events: [pendingMove] });
      pendingMove = undefined;
    }, MOVE_INTERVAL_MS);
  };
}
