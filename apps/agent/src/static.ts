/**
 * Where the agent reads its web pages from: a folder during development, or assets embedded
 * in the single-file exe. Embedded pages are served from memory, never written to disk.
 */
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { getAsset } from "node:sea";

/** Pages never served by the agent, even if present. The debug page lists raw input events. */
export const DEV_ONLY_PAGES = ["debug.html"];

export interface StaticFiles {
  /** Returns the file at a path from `resolvePagePath`, or undefined if there is none. */
  read(path: string): Promise<Uint8Array | undefined>;
}

/**
 * Turns a URL path into a safe relative file path: "/" → "index.html", "/overlay" →
 * "overlay.html". Returns null for traversal attempts, malformed paths and dev-only pages.
 */
export function resolvePagePath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (/[\\:\0]/.test(decoded)) return null;
  const parts = decoded.split("/").filter((p) => p !== "");
  if (parts.some((p) => p === "." || p === "..")) return null;
  if (decoded.endsWith("/") || parts.length === 0) parts.push("index.html");
  const last = parts.at(-1)!;
  if (!last.includes(".")) parts[parts.length - 1] = `${last}.html`;
  if (DEV_ONLY_PAGES.includes(parts.at(-1)!.toLowerCase())) return null;
  return parts.join("/");
}

/** Pages from a folder on disk, such as apps/web/dist. */
export class DirStaticFiles implements StaticFiles {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  async read(path: string): Promise<Uint8Array | undefined> {
    const file = resolve(this.root, path);
    if (!file.startsWith(this.root + sep)) return undefined;
    const st = await stat(file).catch(() => undefined);
    return st?.isFile() ? readFile(file) : undefined;
  }
}

/** Pages embedded in the single-file exe as assets named `<prefix><path>`. */
export class SeaStaticFiles implements StaticFiles {
  private readonly prefix: string;

  constructor(prefix = "web/") {
    this.prefix = prefix;
  }

  async read(path: string): Promise<Uint8Array | undefined> {
    try {
      return new Uint8Array(getAsset(this.prefix + path));
    } catch {
      return undefined; // no such asset
    }
  }
}
