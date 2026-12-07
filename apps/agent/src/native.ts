/**
 * Loads the native addons (uiohook and koffi) inside the single-file exe.
 *
 * Node can only load a native addon from a file, so the exe carries each as an asset and
 * writes it once to a fixed, versioned path under %LOCALAPPDATA%. It is reused on later runs
 * rather than unpacked to a fresh temp file each time.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getAsset } from "node:sea";

/** Asset names. Must match NATIVE_ASSETS in scripts/build-exe.mjs. */
export const NATIVE_ASSET = "native/uiohook-napi.node";
export const KOFFI_ASSET = "native/koffi.node";

export function nativeDir(): string {
  return join(
    process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
    "StreamInputOverlay",
    "native",
  );
}

export function loadEmbeddedNative(asset = NATIVE_ASSET): unknown {
  const bytes = new Uint8Array(getAsset(asset));
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const name = asset.replace(/^native\//, "").replace(/\.node$/, "");
  const dir = nativeDir();
  const file = join(dir, `${name}-${hash}.node`);
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, file);
  }
  const mod = { exports: {} as unknown };
  process.dlopen(mod, file);
  return mod.exports;
}
