import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DirStaticFiles, resolvePagePath } from "../src/static";

describe("resolvePagePath", () => {
  it("maps URL paths to page files", () => {
    expect(resolvePagePath("/")).toBe("index.html");
    expect(resolvePagePath("/overlay")).toBe("overlay.html");
    expect(resolvePagePath("/overlay.html")).toBe("overlay.html");
    expect(resolvePagePath("/assets/index-abc.js")).toBe("assets/index-abc.js");
    expect(resolvePagePath("/assets/")).toBe("assets/index.html");
  });

  it("refuses traversal and malformed paths", () => {
    for (const bad of [
      "/../secret.txt",
      "/assets/../../x",
      "/%2e%2e/x",
      "/..%5cx",
      "/C:/Windows/win.ini",
      "/%00",
      "/%E0%A4%A",
    ]) {
      expect(resolvePagePath(bad), bad).toBeNull();
    }
  });

  it("refuses the dev-only debug page in any form", () => {
    for (const p of ["/debug", "/debug.html", "/DEBUG.HTML", "/x/../debug.html"]) {
      expect(resolvePagePath(p), p).toBeNull();
    }
  });
});

describe("DirStaticFiles", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "sio-dir-"));
    await writeFile(join(dir, "index.html"), "hi");
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("reads files inside its folder only", async () => {
    const files = new DirStaticFiles(dir);
    expect(Buffer.from((await files.read("index.html"))!).toString()).toBe("hi");
    expect(await files.read("missing.html")).toBeUndefined();
    expect(await files.read("../outside.txt")).toBeUndefined();
  });
});
