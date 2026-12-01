// Builds the single-file Windows exe: bundles the agent, embeds the web pages and the
// uiohook native addon as assets, and runs `node --build-sea`.
// Run via `npm run build:exe` from the repo root (it builds the web pages first).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const agentDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(agentDir, "../..");
const webDist = join(repo, "apps/web/dist");
const outDir = join(agentDir, "dist");
const exe = join(outDir, "StreamInputOverlay.exe");
const nativeAddon = join(repo, "node_modules/uiohook-napi/prebuilds/win32-x64/uiohook-napi.node");

// Must match the dev-only list in src/static.ts and the asset names in src/native.ts.
const DEV_ONLY_PAGES = ["debug.html"];
const NATIVE_ASSET = "native/uiohook-napi.node";

if (process.platform !== "win32") throw new Error("The exe is built on Windows only.");
if (!existsSync(join(webDist, "index.html"))) {
  throw new Error("apps/web/dist is missing. Run `npm run build` first.");
}
if (!existsSync(nativeAddon)) throw new Error(`Native addon not found: ${nativeAddon}`);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 1. Bundle the agent into one CommonJS file.
const main = join(outDir, "agent.cjs");
await build({
  entryPoints: [join(agentDir, "src/cli.ts")],
  outfile: main,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  legalComments: "none",
  logLevel: "warning",
  // import.meta.url is only used when running from source, never inside the exe.
  logOverride: { "empty-import-meta": "silent" },
  plugins: [
    {
      name: "embedded-native",
      setup(b) {
        b.onResolve({ filter: /^node-gyp-build$/ }, () => ({
          path: join(agentDir, "scripts/node-gyp-build-shim.cjs"),
        }));
      },
    },
  ],
});

// 2. Collect assets: every built web file, plus the native addon.
const assets = { [NATIVE_ASSET]: nativeAddon };
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) walk(file);
    else {
      const rel = relative(webDist, file).split(sep).join("/");
      if (DEV_ONLY_PAGES.includes(name.toLowerCase())) {
        throw new Error(`Refusing to embed dev-only page ${rel}. Check SHIPPED_PAGES.`);
      }
      assets[`web/${rel}`] = file;
    }
  }
};
walk(webDist);

// 3. Build the exe.
const config = join(outDir, "sea-config.json");
writeFileSync(
  config,
  JSON.stringify(
    { main, output: exe, disableExperimentalSEAWarning: true, useCodeCache: false, assets },
    null,
    2,
  ),
);
execFileSync(process.execPath, ["--build-sea", config], { stdio: "inherit" });

const mb = (statSync(exe).size / 1024 / 1024).toFixed(1);
console.log(`\nBuilt ${relative(repo, exe)} (${mb} MB) with ${Object.keys(assets).length} assets.`);
