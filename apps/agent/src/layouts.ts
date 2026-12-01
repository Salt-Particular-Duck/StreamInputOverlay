/**
 * Saved layouts: one JSON file per overlay in the config folder, alongside the built-in presets.
 * Files hold appearance settings only, never input.
 */
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getPreset, type Layout, LAYOUT_ID_PATTERN, parseLayout, PRESETS } from "@sio/core";

export const MAX_SAVED_LAYOUTS = 200;
/** Largest layout file accepted, in bytes. A full keyboard with a theme is about 10 KB. */
export const MAX_LAYOUT_BYTES = 256 * 1024;

/** Where saved layouts live. Override with SIO_CONFIG_DIR. */
export function layoutsDir(): string {
  const base =
    process.env.SIO_CONFIG_DIR ??
    join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "StreamInputOverlay");
  return join(base, "layouts");
}

export interface LayoutEntry extends Layout {
  builtin: boolean;
}

export class LayoutError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class LayoutStore {
  /** Folder for saved layouts, or null for presets only. */
  private readonly dir: string | null;

  constructor(dir: string | null) {
    this.dir = dir;
  }

  private file(id: string) {
    if (!this.dir || !LAYOUT_ID_PATTERN.test(id)) return null;
    return join(this.dir, `${id}.json`);
  }

  private async readSaved(id: string): Promise<Layout | undefined> {
    const file = this.file(id);
    if (!file) return undefined;
    try {
      const layout = parseLayout(JSON.parse(await readFile(file, "utf8")));
      return layout?.id === id ? layout : undefined;
    } catch {
      return undefined; // missing or unreadable: treat as absent, never crash
    }
  }

  async get(id: string): Promise<Layout | undefined> {
    return getPreset(id) ?? (await this.readSaved(id));
  }

  async list(): Promise<LayoutEntry[]> {
    const saved: LayoutEntry[] = [];
    if (this.dir) {
      const names = await readdir(this.dir).catch(() => [] as string[]);
      for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
        const layout = getPreset(name.slice(0, -5))
          ? undefined
          : await this.readSaved(name.slice(0, -5));
        if (layout) saved.push({ ...layout, builtin: false });
      }
    }
    return [...PRESETS.map((p) => ({ ...p, builtin: true })), ...saved];
  }

  /** Validates and saves a layout. Returns the layout as stored. */
  async save(id: string, raw: unknown): Promise<Layout> {
    if (getPreset(id))
      throw new LayoutError(409, `"${id}" is a built-in layout. Save a copy instead.`);
    const file = this.file(id);
    if (!file) throw new LayoutError(400, "Invalid layout id.");
    const layout = parseLayout(raw);
    if (!layout || layout.id !== id) throw new LayoutError(400, "Invalid layout.");
    const exists = (await this.readSaved(id)) !== undefined;
    if (!exists && (await this.list()).filter((l) => !l.builtin).length >= MAX_SAVED_LAYOUTS) {
      throw new LayoutError(409, `You can save up to ${MAX_SAVED_LAYOUTS} layouts.`);
    }
    await mkdir(this.dir!, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(layout, null, 2)}\n`);
    await rename(tmp, file);
    return layout;
  }

  async remove(id: string): Promise<void> {
    if (getPreset(id)) throw new LayoutError(409, "Built-in layouts cannot be deleted.");
    const file = this.file(id);
    if (!file || !(await this.readSaved(id))) throw new LayoutError(404, "No such layout.");
    await rm(file);
  }
}
