// Builds the single-file Windows exe: bundles the agent, embeds the web pages and the
// native addons (uiohook, koffi) as assets, and runs `node --build-sea` on a prepared copy of node.exe
// (Node's signature removed, our name, version and icon set).
// Run via `npm run build:exe` from the repo root (it builds the web pages first).
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { rcedit } from "rcedit";
import { peInfo, SUBSYSTEM_GUI, setSubsystem, stripSignature } from "./pe.mjs";

const agentDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(agentDir, "../..");
const webDist = join(repo, "apps/web/dist");
const outDir = join(agentDir, "dist");
const exe = join(outDir, "StreamInputOverlay.exe");
// Native addons, by asset name. Must match NATIVE_ASSET and KOFFI_ASSET in src/native.ts.
const NATIVE_ASSETS = {
  "native/uiohook-napi.node": join(
    repo,
    "node_modules/uiohook-napi/prebuilds/win32-x64/uiohook-napi.node",
  ),
  "native/koffi.node": join(repo, "node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node"),
};

// Must match the dev-only list in src/static.ts.
const DEV_ONLY_PAGES = ["debug.html"];

export const version = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;

if (process.platform !== "win32") throw new Error("The exe is built on Windows only.");
// The version shown by the agent must match the release version.
const configSrc = readFileSync(join(agentDir, "src/config.ts"), "utf8");
if (!configSrc.includes(`AGENT_VERSION = "${version}"`)) {
  throw new Error(`AGENT_VERSION in apps/agent/src/config.ts must be "${version}".`);
}
if (!existsSync(join(webDist, "index.html"))) {
  throw new Error("apps/web/dist is missing. Run `npm run build` first.");
}
for (const file of Object.values(NATIVE_ASSETS)) {
  if (!existsSync(file)) throw new Error(`Native addon not found: ${file}`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 1. Bundle the agent into one CommonJS file. The metafile lists what was bundled, for the
//    third-party notices.
const main = join(outDir, "agent.cjs");
const result = await build({
  entryPoints: [join(agentDir, "src/cli.ts")],
  outfile: main,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  legalComments: "none",
  logLevel: "warning",
  metafile: true,
  // import.meta.url is only used when running from source, never inside the exe.
  logOverride: { "empty-import-meta": "silent" },
  plugins: [
    {
      name: "embedded-native",
      setup(b) {
        b.onResolve({ filter: /^node-gyp-build$/ }, () => ({
          path: join(agentDir, "scripts/node-gyp-build-shim.cjs"),
        }));
        b.onResolve({ filter: /^koffi$/ }, () => ({
          path: join(agentDir, "scripts/koffi-shim.cjs"),
        }));
      },
    },
  ],
});
writeFileSync(join(outDir, "meta.json"), JSON.stringify(result.metafile));

// 2. Collect assets: every built web file, plus the native addons.
const assets = { ...NATIVE_ASSETS };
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

// 3. Prepare the base executable: a copy of node.exe without Node's signature (it would be
//    invalid once modified, which looks like tampering) and with our own details and icon.
const base = join(outDir, "node-base.exe");
copyFileSync(process.execPath, base);
// A GUI program: no console window. The agent lives in the tray instead.
writeFileSync(base, setSubsystem(stripSignature(readFileSync(base)), SUBSYSTEM_GUI));
const fileVersion = `${version}.0`;
await rcedit(base, {
  icon: join(agentDir, "assets/icon.ico"),
  "file-version": fileVersion,
  "product-version": fileVersion,
  "version-string": {
    FileDescription: "StreamInputOverlay",
    ProductName: "StreamInputOverlay",
    CompanyName: "Salt-Particular-Duck",
    LegalCopyright: "Copyright (c) 2026 Salt-Particular-Duck. MIT License.",
    OriginalFilename: "StreamInputOverlay.exe",
    InternalName: "StreamInputOverlay",
  },
});

// 4. Build the exe from the prepared base.
const config = join(outDir, "sea-config.json");
writeFileSync(
  config,
  JSON.stringify(
    {
      main,
      output: exe,
      executable: base,
      disableExperimentalSEAWarning: true,
      useCodeCache: false,
      assets,
    },
    null,
    2,
  ),
);
execFileSync(process.execPath, ["--build-sea", config], { stdio: "inherit" });
rmSync(base);

// 5. Check the result.
const info = peInfo(readFileSync(exe));
if (info.signatureBytes !== 0) throw new Error("The exe still carries a signature table.");
if (info.subsystem !== SUBSYSTEM_GUI) throw new Error("The exe is not a GUI program.");
if (info.fileDescription !== "StreamInputOverlay") {
  throw new Error(`Unexpected FileDescription "${info.fileDescription}".`);
}
const mb = (statSync(exe).size / 1024 / 1024).toFixed(1);
console.log(
  `\nBuilt ${relative(repo, exe)} ${version} (${mb} MB, ${Object.keys(assets).length} assets, unsigned).`,
);
