// Packages a built exe for release: a versioned folder and zip with the exe, a user guide,
// the licence, third-party notices and licence texts, plus SHA-256 checksums.
// Run via `npm run release` (which tests, typechecks and builds the exe first).
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createZip } from "./zip.mjs";

const agentDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(agentDir, "../..");
const exe = join(agentDir, "dist/StreamInputOverlay.exe");
const meta = join(agentDir, "dist/meta.json");
const licenses = join(repo, "third_party/licenses");
const version = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;
const name = `StreamInputOverlay-${version}-win-x64`;
const releaseDir = join(repo, "release");
const outDir = join(releaseDir, name);

if (!existsSync(exe) || !existsSync(meta))
  throw new Error("Build the exe first: npm run build:exe");

// The exe embeds the Node.js that built it, so the shipped Node licence must match it.
const nodeLicenseVersion = readFileSync(join(licenses, "Node.js-VERSION.txt"), "utf8").trim();
if (nodeLicenseVersion !== process.version) {
  throw new Error(
    `third_party/licenses/Node.js-LICENSE.txt is for ${nodeLicenseVersion}, but the exe embeds ` +
      `${process.version}. Update it from https://github.com/nodejs/node/blob/${process.version}/LICENSE`,
  );
}

// --- Third-party notices, from what esbuild actually bundled ---
const pkgJson = (pkg) =>
  JSON.parse(readFileSync(join(repo, "node_modules", pkg, "package.json"), "utf8"));
const licenseText = (pkg) => {
  const dir = join(repo, "node_modules", pkg);
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!file) throw new Error(`No licence file found for ${pkg}`);
  return readFileSync(join(dir, file), "utf8").trim();
};
const bundled = new Set();
for (const input of Object.keys(JSON.parse(readFileSync(meta, "utf8")).inputs)) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(input.replaceAll("\\", "/"));
  if (m && !m[1].startsWith("@sio/")) bundled.add(m[1]);
}
if (!bundled.has("uiohook-napi")) throw new Error("uiohook-napi missing from the bundle metafile.");

const rule = "=".repeat(78);
const sections = [
  `StreamInputOverlay ${version}: third-party notices\n${rule}\n\n` +
    `StreamInputOverlay is MIT licensed (see LICENSE.txt). It includes the software below.\n`,
  `Node.js ${process.version}\n${"-".repeat(78)}\n` +
    `The exe is built on the Node.js runtime. Node.js is MIT licensed and includes further\n` +
    `third-party components; the full text is in licenses/Node.js-LICENSE.txt.\n` +
    `Source: https://github.com/nodejs/node/tree/${process.version}\n`,
  `libuiohook (LGPL-3.0-or-later)\n${"-".repeat(78)}\n` +
    `Copyright (C) 2006-2023 Alexander Barker. https://github.com/kwhat/libuiohook\n\n` +
    `libuiohook is compiled into the uiohook-napi native addon (the version vendored in\n` +
    `uiohook-napi ${pkgJson("uiohook-napi").version}). It is licensed under the GNU Lesser General Public License,\n` +
    `version 3 or later: licenses/LGPL-3.0.txt, which builds on licenses/GPL-3.0.txt.\n\n` +
    `Source code for the addon, including libuiohook:\n` +
    `  https://github.com/SnosMe/uiohook-napi/tree/v${pkgJson("uiohook-napi").version}\n\n` +
    `Replacing the library: on first launch StreamInputOverlay writes the addon to\n` +
    `  %LOCALAPPDATA%\\StreamInputOverlay\\native\\uiohook-napi-<id>.node\n` +
    `and loads it from that file on every run. To use your own build of libuiohook, build\n` +
    `uiohook-napi from source and replace that file, keeping its name.\n`,
  // koffi's native addon is embedded (not bundled), so it isn't in the metafile.
  `koffi ${pkgJson("koffi").version} (${pkgJson("koffi").license})\n${"-".repeat(78)}\n` +
    `Used to read raw mouse movement. Written on first launch to\n` +
    `  %LOCALAPPDATA%\\StreamInputOverlay\\native\\koffi-<id>.node\n` +
    `Source: https://github.com/Koromix/koffi\n\n` +
    `${licenseText("koffi")}\n`,
  ...[...bundled].sort().map((pkg) => {
    const p = pkgJson(pkg);
    return `${pkg} ${p.version} (${p.license})\n${"-".repeat(78)}\n${licenseText(pkg)}\n`;
  }),
];

// --- User guide ---
const guide = `StreamInputOverlay ${version}
${rule}

Shows your keyboard and mouse input on stream as an OBS browser source.

GETTING STARTED
1. Double-click StreamInputOverlay.exe. Your browser opens the start page at
   http://127.0.0.1:4646, and StreamInputOverlay runs in the system tray (the icons by
   the clock). There is no window to keep open.
2. Pick a layout and click "Copy URL".
3. In OBS, add a Browser source, paste the URL, and set the width and height shown
   for that layout (WASD cluster: 480 x 324).
4. Keep StreamInputOverlay running while you stream. To stop it, right-click its tray
   icon and choose Quit. Click the icon to open the start page again.

The overlay is transparent, dims while StreamInputOverlay is closed, and reconnects by
itself when you start it again.

CUSTOMIZE
On the start page, click "Customize a copy" on a layout, or "New layout". In the editor:
- Drag keys to move them, press a key to add it, give keys custom labels and sizes.
- Turn the mouse buttons, scroll wheel and movement direction on or off.
- Pick a theme (colours, glow, font, animation) and export or import it as a file.
Click Save. Each layout gets its own overlay URL, and OBS sources showing it update at
once. Movement direction reads the mouse itself, so it also works in games that lock the
cursor, such as shooters.

"WINDOWS PROTECTED YOUR PC"
This build is not code-signed yet, so Windows SmartScreen may warn about it. Click
"More info", then "Run anyway". Some work or school PCs block unsigned programs
entirely; that is a policy on that PC, not a problem with the file.

To check your download, compare its SHA-256 hash with SHA256SUMS.txt:
  certutil -hashfile StreamInputOverlay.exe SHA256

PRIVACY
StreamInputOverlay reads keyboard and mouse input only to show it in your overlay.
- Nothing is stored: no logs or history of what you press.
- Only keys your overlay shows leave the input hook. Events carry key names (KeyW),
  never typed characters.
- Mouse movement is sent as direction and distance only, never your cursor position.
- Nothing leaves your PC. It listens on 127.0.0.1 only, makes no internet connections,
  and refuses requests from other websites.

OPTIONS (command line)
  StreamInputOverlay.exe --demo     scripted input, no keyboard hook
  StreamInputOverlay.exe --help     all options
  set SIO_PORT=5000                 use another port

UPDATE
Quit StreamInputOverlay from its tray icon and replace the exe. Your saved layouts and
OBS URLs are kept.

UNINSTALL
Quit it from its tray icon, then delete StreamInputOverlay.exe and the folder %LOCALAPPDATA%\\StreamInputOverlay.
Your saved layouts are in its "layouts" folder; back them up first to keep them.

Source and issues: https://github.com/Salt-Particular-Duck/StreamInputOverlay
Licence: MIT (LICENSE.txt). Third-party notices: THIRD-PARTY-NOTICES.txt.
`;

// --- Assemble ---
const crlf = (s) => s.replace(/\r?\n/g, "\r\n"); // Notepad-friendly text files
const files = [
  { name: "StreamInputOverlay.exe", data: readFileSync(exe) },
  { name: "README.txt", data: Buffer.from(crlf(guide)) },
  { name: "LICENSE.txt", data: Buffer.from(crlf(readFileSync(join(repo, "LICENSE"), "utf8"))) },
  { name: "THIRD-PARTY-NOTICES.txt", data: Buffer.from(crlf(sections.join("\n\n"))) },
  ...["Node.js-LICENSE.txt", "LGPL-3.0.txt", "GPL-3.0.txt"].map((f) => ({
    name: `licenses/${f}`,
    data: Buffer.from(crlf(readFileSync(join(licenses, f), "utf8"))),
  })),
];

rmSync(releaseDir, { recursive: true, force: true });
for (const f of files) {
  const target = join(outDir, f.name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, f.data);
}
const zipPath = join(releaseDir, `${name}.zip`);
writeFileSync(zipPath, createZip(files.map((f) => ({ name: `${name}/${f.name}`, data: f.data }))));

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const sums =
  `${sha(join(outDir, "StreamInputOverlay.exe"))}  StreamInputOverlay.exe\n` +
  `${sha(zipPath)}  ${name}.zip\n`;
writeFileSync(join(releaseDir, "SHA256SUMS.txt"), sums);
writeFileSync(join(outDir, "SHA256SUMS.txt"), sums.split("\n")[0] + "\n");

const mb = (f) => (statSync(f).size / 1024 / 1024).toFixed(1) + " MB";
console.log(`\nRelease ${version} in ${relative(repo, releaseDir)}:`);
console.log(`  ${name}/            ${files.length + 1} files`);
console.log(`  ${name}.zip         ${mb(zipPath)}`);
console.log(`  SHA256SUMS.txt`);
console.log(`\nBundled third-party packages: ${[...bundled].sort().join(", ")}`);
console.log(sums.trim());
