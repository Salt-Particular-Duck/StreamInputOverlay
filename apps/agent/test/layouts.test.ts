import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPreset, parseServerMessage, type ServerMessage, toEditable } from "@sio/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { LayoutStore } from "../src/layouts";
import { AgentServer } from "../src/server";
import { FakeSource } from "../src/source";

const mine = () => toEditable(getPreset("wasd")!, "my-wasd", "My WASD");

describe("LayoutStore", () => {
  let dir: string;
  let store: LayoutStore;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "sio-layouts-"));
    store = new LayoutStore(dir);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("saves, lists, loads and removes layouts", async () => {
    const saved = await store.save("my-wasd", mine());
    expect(saved).toEqual(mine());
    expect(await readdir(dir)).toEqual(["my-wasd.json"]);
    expect(await store.get("my-wasd")).toEqual(saved);
    const list = await store.list();
    expect(list.filter((l) => l.builtin).map((l) => l.id)).toEqual(["wasd", "keyboard", "mouse"]);
    expect(list.find((l) => l.id === "my-wasd")?.builtin).toBe(false);
    await store.remove("my-wasd");
    expect(await store.get("my-wasd")).toBeUndefined();
  });

  it("protects the built-in presets", async () => {
    await expect(store.save("wasd", { ...mine(), id: "wasd" })).rejects.toMatchObject({
      status: 409,
    });
    await expect(store.remove("wasd")).rejects.toMatchObject({ status: 409 });
  });

  it("rejects ids that differ from the body or are unsafe", async () => {
    await expect(store.save("other", mine())).rejects.toMatchObject({ status: 400 });
    await expect(store.save("../evil", { ...mine(), id: "../evil" })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("skips unreadable or mismatched files instead of failing", async () => {
    await writeFile(join(dir, "broken.json"), "{not json");
    await writeFile(join(dir, "renamed.json"), JSON.stringify({ ...mine(), id: "my-wasd" }));
    const ids = (await store.list()).map((l) => l.id);
    expect(ids).toEqual(["wasd", "keyboard", "mouse"]);
  });

  it("works with presets only when there is no folder", async () => {
    const presetsOnly = new LayoutStore(null);
    expect((await presetsOnly.list()).length).toBe(3);
    await expect(presetsOnly.save("my-wasd", mine())).rejects.toMatchObject({ status: 400 });
  });
});

describe("layout API", () => {
  let dir: string;
  let server: AgentServer;
  let base: string;
  const origin = () => ({ origin: base });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "sio-api-"));
    server = new AgentServer({
      port: 0,
      source: new FakeSource(),
      layouts: new LayoutStore(dir),
    });
    base = `http://127.0.0.1:${await server.listen()}`;
  });
  afterEach(async () => {
    await server.close();
    await rm(dir, { recursive: true, force: true });
  });

  const put = (id: string, body: unknown, headers: Record<string, string> = origin()) =>
    fetch(`${base}/api/layouts/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("saves and serves a layout", async () => {
    expect((await put("my-wasd", mine())).status).toBe(200);
    const got = await (await fetch(`${base}/api/layouts/my-wasd`)).json();
    expect(got).toEqual(mine());
    const list = (await (await fetch(`${base}/api/layouts`)).json()) as { id: string }[];
    expect(list.map((l) => l.id)).toContain("my-wasd");
  });

  it("refuses writes without a loopback Origin", async () => {
    expect((await put("my-wasd", mine(), {})).status).toBe(403);
    expect((await put("my-wasd", mine(), { origin: "https://evil.example" })).status).toBe(403);
    const del = await fetch(`${base}/api/layouts/my-wasd`, { method: "DELETE" });
    expect(del.status).toBe(403);
  });

  it("refuses bad bodies and non-JSON content", async () => {
    expect((await put("my-wasd", "{oops")).status).toBe(400);
    expect((await put("my-wasd", { id: "my-wasd", keys: "x" })).status).toBe(200); // repaired
    expect((await put("wasd", { ...mine(), id: "wasd" })).status).toBe(409);
    const big = { ...mine(), name: "x".repeat(300 * 1024) };
    expect((await put("my-wasd", big)).status).toBe(413);
    const text = await fetch(`${base}/api/layouts/my-wasd`, {
      method: "PUT",
      headers: { "content-type": "text/plain", ...origin() },
      body: JSON.stringify(mine()),
    });
    expect(text.status).toBe(415);
  });

  it("returns 400 for a malformed id and 404 for an unknown one", async () => {
    expect((await fetch(`${base}/api/layouts/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${base}/api/layouts/nope`)).status).toBe(404);
  });

  it("pushes a saved layout to overlays showing it, live", async () => {
    await put("my-wasd", mine());
    const ws = new WebSocket(`${base.replace("http", "ws")}/ws?layout=my-wasd`, {
      headers: origin(),
    });
    const messages: ServerMessage[] = [];
    ws.on("message", (d) => {
      const m = parseServerMessage(String(d));
      if (m) messages.push(m);
    });
    await vi.waitFor(() => expect(messages).toHaveLength(1));
    expect(messages[0]).toMatchObject({ type: "hello", layout: { name: "My WASD" } });
    expect(server.clientCount("my-wasd")).toBe(1);

    await put("my-wasd", { ...mine(), name: "Renamed", labels: { KeyW: "Up" } });
    await vi.waitFor(() => expect(messages).toHaveLength(2));
    expect(messages[1]).toMatchObject({
      type: "hello",
      layout: { name: "Renamed", labels: { KeyW: "Up" } },
    });

    expect(
      (await fetch(`${base}/api/layouts/my-wasd`, { method: "DELETE", headers: origin() })).status,
    ).toBe(204);
    await vi.waitFor(() => expect(messages).toHaveLength(3));
    expect(messages[2]?.type).toBe("error");
    ws.close();
  });

  it("filters input by the updated layout after a save", async () => {
    const source = new FakeSource();
    await server.close();
    server = new AgentServer({ port: 0, source, layouts: new LayoutStore(dir) });
    base = `http://127.0.0.1:${await server.listen()}`;
    await put("my-wasd", mine());

    const ws = new WebSocket(`${base.replace("http", "ws")}/ws?layout=my-wasd`, {
      headers: origin(),
    });
    const inputs: string[] = [];
    let hellos = 0;
    ws.on("message", (d) => {
      const m = parseServerMessage(String(d));
      if (m?.type === "hello") hellos++;
      if (m?.type === "input") for (const e of m.events) if (e.kind === "key") inputs.push(e.key);
    });
    await vi.waitFor(() => expect(hellos).toBe(1));

    await put("my-wasd", { ...mine(), keys: ["KeyP"], placements: {} });
    await vi.waitFor(() => expect(hellos).toBe(2));
    source.push({ kind: "key", key: "KeyW", down: true, t: 1 }); // no longer shown
    source.push({ kind: "key", key: "KeyP", down: true, t: 2 });
    await vi.waitFor(() => expect(inputs).toEqual(["KeyP"]));
    ws.close();
  });
});
