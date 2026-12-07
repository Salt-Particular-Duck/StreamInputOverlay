/**
 * Local HTTP + WebSocket server. Serves the web pages and streams input to overlays on /ws.
 *
 * Privacy rules enforced here:
 * - Listens on 127.0.0.1 only, and rejects requests whose Host or Origin is not loopback
 *   (blocks other websites and DNS-rebinding pages from reading input).
 * - Each client gets only the events its layout shows; everything else is dropped.
 * - Events are never stored or logged.
 * - Layout writes (PUT/DELETE) need a loopback Origin header, so other websites cannot change
 *   what an overlay shows.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname } from "node:path";
import {
  DEFAULT_LAYOUT_ID,
  type InputEvent,
  type Layout,
  layoutShows,
  type ServerMessage,
  WS_PATH,
} from "@sio/core";
import { WebSocket, WebSocketServer } from "ws";
import { AGENT_HOST, AGENT_INFO_PATH, AGENT_NAME, AGENT_VERSION } from "./config";
import { LayoutError, LayoutStore, MAX_LAYOUT_BYTES } from "./layouts";
import type { InputSource } from "./source";
import { resolvePagePath, type StaticFiles } from "./static";

/** Pointer movement is sent at most this often per client (about one frame at 60 fps). */
export const MOVE_INTERVAL_MS = 16;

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
  /** Web pages to serve. Without them only the API and WebSocket are served. */
  pages?: StaticFiles;
  /** Saved layouts. Without a store only the built-in presets are available. */
  layouts?: LayoutStore;
}

/** A connected overlay: its layout can be swapped when the layout is saved. */
interface Client {
  setLayout(layout: Layout): void;
  send(msg: ServerMessage): void;
}

/** Write requests must come from a loopback page, never from a missing or foreign Origin. */
function isAllowedWrite(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  return isAllowedRequest(req) && origin !== undefined && isLoopback(origin, true);
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      // Past the limit, keep reading but discard, so the client still gets a 413 reply.
      if (size <= MAX_LAYOUT_BYTES) chunks.push(c);
    });
    req.on("end", () => {
      if (size > MAX_LAYOUT_BYTES) return reject(new LayoutError(413, "Layout too large."));
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new LayoutError(400, "Body is not valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

export class AgentServer {
  private readonly http: Server;
  private readonly wss: WebSocketServer;
  private readonly opts: AgentServerOptions;
  private readonly layouts: LayoutStore;
  private readonly clients = new Map<string, Set<Client>>();

  constructor(opts: AgentServerOptions) {
    this.opts = opts;
    this.layouts = opts.layouts ?? new LayoutStore(null);
    this.http = createServer((req, res) => void this.handleHttp(req, res));
    this.wss = new WebSocketServer({ noServer: true });
    this.http.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== WS_PATH || !isAllowedRequest(req)) {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => void this.onClient(ws, url));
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

  private async onClient(ws: WebSocket, url: URL) {
    const send = (msg: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    };
    const layoutId = url.searchParams.get("layout") ?? DEFAULT_LAYOUT_ID;
    const layout = await this.layouts.get(layoutId);
    if (!layout) {
      send({ type: "error", message: `Unknown layout "${layoutId}"` });
      ws.close(4004, "unknown layout");
      return;
    }

    let unsubscribe = () => {};
    const client: Client = {
      send,
      setLayout: (next) => {
        unsubscribe();
        unsubscribe = this.opts.source.onInput(createClientFilter(next, send));
        send({ type: "hello", agentVersion: AGENT_VERSION, layout: next });
      },
    };
    client.setLayout(layout);
    const group = this.clients.get(layoutId) ?? new Set<Client>();
    group.add(client);
    this.clients.set(layoutId, group);

    const cleanup = () => {
      unsubscribe();
      group.delete(client);
      if (!group.size) this.clients.delete(layoutId);
    };
    ws.on("close", cleanup);
    ws.on("error", cleanup);
  }

  /** Number of overlays currently showing a layout. */
  clientCount(layoutId: string): number {
    return this.clients.get(layoutId)?.size ?? 0;
  }

  private json(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  }

  /** GET, PUT and DELETE for /api/layouts and /api/layouts/<id>. */
  private async handleLayouts(req: IncomingMessage, res: ServerResponse, path: string) {
    if (path === "/api/layouts") {
      if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
      return this.json(res, 200, await this.layouts.list());
    }
    try {
      let id: string;
      try {
        id = decodeURIComponent(path.slice("/api/layouts/".length));
      } catch {
        throw new LayoutError(400, "Invalid layout id.");
      }
      switch (req.method) {
        case "GET": {
          const layout = await this.layouts.get(id);
          return layout
            ? this.json(res, 200, layout)
            : this.json(res, 404, { error: "No such layout." });
        }
        case "PUT": {
          if (!isAllowedWrite(req)) return this.json(res, 403, { error: "Forbidden." });
          if (!req.headers["content-type"]?.startsWith("application/json")) {
            return this.json(res, 415, { error: "Send JSON." });
          }
          const saved = await this.layouts.save(id, await readJsonBody(req));
          // Live update: overlays showing this layout redraw at once.
          for (const c of this.clients.get(id) ?? []) c.setLayout(saved);
          return this.json(res, 200, saved);
        }
        case "DELETE": {
          if (!isAllowedWrite(req)) return this.json(res, 403, { error: "Forbidden." });
          await this.layouts.remove(id);
          for (const c of this.clients.get(id) ?? []) {
            c.send({ type: "error", message: `Layout "${id}" was deleted.` });
          }
          res.writeHead(204);
          return res.end();
        }
        default:
          return this.json(res, 405, { error: "Method not allowed." });
      }
    } catch (err) {
      if (err instanceof LayoutError) return this.json(res, err.status, { error: err.message });
      return this.json(res, 500, { error: "Could not complete the request." });
    }
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse) {
    if (!isAllowedRequest(req)) {
      res.writeHead(403);
      return res.end();
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    // Lets a second launch check that this port really is StreamInputOverlay.
    if (url.pathname === AGENT_INFO_PATH) {
      if (req.method !== "GET") return this.json(res, 405, { error: "Method not allowed." });
      return this.json(res, 200, { name: AGENT_NAME, version: AGENT_VERSION });
    }
    if (url.pathname === "/api/layouts" || url.pathname.startsWith("/api/layouts/")) {
      return this.handleLayouts(req, res, url.pathname);
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      return res.end();
    }

    const pages = this.opts.pages;
    if (!pages) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Web pages not built. Run `npm run build`, or `npm run dev` for development.");
    }
    // resolvePagePath also refuses the dev-only debug page.
    const path = resolvePagePath(url.pathname);
    const body = path ? await pages.read(path) : undefined;
    if (!path || !body) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Not found");
    }
    res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  }
}

/**
 * Per-client filter: drops events the layout does not show, sends the rest at once, and
 * adds up pointer movement into at most one message per MOVE_INTERVAL_MS.
 */
export function createClientFilter(layout: Layout, send: (msg: ServerMessage) => void) {
  let pending: { dx: number; dy: number; t: number } | undefined;
  let moveTimer: ReturnType<typeof setTimeout> | undefined;
  return (event: InputEvent) => {
    if (!layoutShows(layout, event)) return;
    if (event.kind !== "move") {
      send({ type: "input", events: [event] });
      return;
    }
    // Add up movement within the interval so no motion is lost, then send it once.
    pending = pending
      ? { dx: pending.dx + event.dx, dy: pending.dy + event.dy, t: event.t }
      : { dx: event.dx, dy: event.dy, t: event.t };
    if (moveTimer) return;
    moveTimer = setTimeout(() => {
      moveTimer = undefined;
      if (pending) send({ type: "input", events: [{ kind: "move", ...pending }] });
      pending = undefined;
    }, MOVE_INTERVAL_MS);
  };
}
