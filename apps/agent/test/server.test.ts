import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type InputEvent, type Layout, parseServerMessage, type ServerMessage } from "@sio/core";
import { WebSocket } from "ws";
import { AgentServer, createClientFilter, MOVE_INTERVAL_MS } from "../src/server";
import { FakeSource } from "../src/source";
import { DirStaticFiles } from "../src/static";

const key = (k: string, down = true): InputEvent => ({ kind: "key", key: k, down, t: 1 });

describe("AgentServer", () => {
  let source: FakeSource;
  let server: AgentServer;
  let port: number;

  beforeEach(async () => {
    source = new FakeSource();
    server = new AgentServer({ port: 0, source });
    port = await server.listen();
  });

  afterEach(async () => {
    await server.close();
  });

  /** Connects and collects parsed messages. */
  async function connect(query = "", headers: Record<string, string> = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${query}`, {
      headers: { origin: `http://127.0.0.1:${port}`, ...headers },
    });
    const messages: ServerMessage[] = [];
    ws.on("message", (data) => {
      const msg = parseServerMessage(String(data));
      if (msg) messages.push(msg);
    });
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    await vi.waitFor(() => expect(messages.length).toBeGreaterThan(0));
    return { ws, messages };
  }

  it("listens on 127.0.0.1", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/layouts`);
    expect(res.status).toBe(200);
    const layouts = (await res.json()) as Layout[];
    expect(layouts.map((l) => l.id)).toContain("wasd");
  });

  it("sends hello, then only the keys in the client's layout", async () => {
    const { ws, messages } = await connect("?layout=wasd");
    expect(messages[0]).toMatchObject({ type: "hello", layout: { id: "wasd" } });

    source.push(key("KeyP")); // not in the WASD layout
    source.push(key("KeyW"));
    await vi.waitFor(() => expect(messages).toHaveLength(2));
    expect(messages[1]).toEqual({ type: "input", events: [key("KeyW")] });
    ws.close();
  });

  it("filters per client", async () => {
    const wasd = await connect("?layout=wasd");
    const mouse = await connect("?layout=mouse");
    source.push(key("KeyW"));
    source.push({ kind: "button", button: "left", down: true, t: 2 });
    await vi.waitFor(() => expect(wasd.messages).toHaveLength(3));
    await vi.waitFor(() => expect(mouse.messages).toHaveLength(2));
    expect(mouse.messages[1]).toMatchObject({ type: "input", events: [{ kind: "button" }] });
    wasd.ws.close();
    mouse.ws.close();
  });

  it("stops sending to a client after it disconnects", async () => {
    const { ws } = await connect("?layout=wasd");
    ws.close();
    await new Promise((r) => ws.once("close", r));
    expect(() => source.push(key("KeyW"))).not.toThrow();
  });

  it("rejects an unknown layout with an error message", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?layout=nope`);
    const first = await new Promise<string>((resolve) =>
      ws.once("message", (d) => resolve(String(d))),
    );
    expect(parseServerMessage(first)).toMatchObject({ type: "error" });
  });

  it("rejects WebSocket connections from non-loopback origins", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { origin: "https://evil.example" },
    });
    const err = await new Promise<Error>((resolve) => ws.once("error", resolve));
    expect(err.message).toMatch(/403/);
  });

  it("rejects requests with a non-loopback Host (DNS rebinding)", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { host: `evil.example:${port}` },
    });
    const err = await new Promise<Error>((resolve) => ws.once("error", resolve));
    expect(err.message).toMatch(/403/);
  });

  it("accepts localhost origins such as the Vite dev server", async () => {
    const { ws, messages } = await connect("", { origin: "http://localhost:5173" });
    expect(messages[0]?.type).toBe("hello");
    ws.close();
  });
});

describe("createClientFilter", () => {
  const layout: Layout = {
    id: "t",
    name: "t",
    keys: ["KeyW"],
    mouse: { buttons: true, wheel: true, movement: true },
  };

  it("adds up pointer movement into one message per interval", () => {
    vi.useFakeTimers();
    try {
      const sent: ServerMessage[] = [];
      const filter = createClientFilter(layout, (m) => sent.push(m));
      for (let i = 0; i < 50; i++) filter({ kind: "move", dx: 2, dy: -1, t: i });
      expect(sent).toHaveLength(0);
      vi.advanceTimersByTime(MOVE_INTERVAL_MS);
      expect(sent).toEqual([
        { type: "input", events: [{ kind: "move", dx: 100, dy: -50, t: 49 }] },
      ]);
      // The next interval starts from zero.
      filter({ kind: "move", dx: 1, dy: 1, t: 60 });
      vi.advanceTimersByTime(MOVE_INTERVAL_MS);
      expect(sent[1]).toEqual({ type: "input", events: [{ kind: "move", dx: 1, dy: 1, t: 60 }] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends keys immediately, even while movement is pending", () => {
    vi.useFakeTimers();
    try {
      const sent: ServerMessage[] = [];
      const filter = createClientFilter(layout, (m) => sent.push(m));
      filter({ kind: "move", dx: 1, dy: 1, t: 1 });
      filter(key("KeyW"));
      expect(sent).toEqual([{ type: "input", events: [key("KeyW")] }]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("static pages", () => {
  let dir: string;
  let server: AgentServer;
  let port: number;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "sio-static-"));
    for (const page of ["index.html", "overlay.html", "debug.html"]) {
      await writeFile(join(dir, page), `<p>${page}</p>`);
    }
    server = new AgentServer({ port: 0, source: new FakeSource(), pages: new DirStaticFiles(dir) });
    port = await server.listen();
  });

  afterEach(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });

  const status = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).status;

  it("serves the start page and overlay, with or without .html", async () => {
    expect(await status("/")).toBe(200);
    expect(await status("/overlay")).toBe(200);
    expect(await status("/overlay.html")).toBe(200);
  });

  it("never serves the dev-only debug page, even if a copy is present", async () => {
    expect(await status("/debug.html")).toBe(404);
    expect(await status("/debug")).toBe(404);
    expect(await status("/DEBUG.HTML")).toBe(404);
  });
});
