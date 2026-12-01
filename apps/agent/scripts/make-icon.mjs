// Renders assets/icon.svg to a multi-size Windows icon (assets/icon.ico) using headless Edge.
// Run by hand after changing the SVG; the .ico is committed so the exe build needs no browser.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const assets = resolve(dirname(fileURLToPath(import.meta.url)), "../assets");
const svg = readFileSync(join(assets, "icon.svg"), "utf8");
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const port = 9335;

const browser = spawn(edge, [
  "--headless=new",
  "--disable-gpu",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${join(tmpdir(), "sio-icon-profile")}`,
  "about:blank",
]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await wait(200);
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(
      (t) => t.type === "page",
    );
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  pending.get(msg.id)?.(msg.result);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });

await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
const html = `<html><body style="margin:0;background:transparent">${svg.replace("<svg ", '<svg width="256" height="256" ')}</body></html>`;
await send("Page.navigate", {
  url: `data:text/html;base64,${Buffer.from(html).toString("base64")}`,
});
await wait(800);

const pngs = [];
for (const size of SIZES) {
  const r = await send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: 256, height: 256, scale: size / 256 },
  });
  pngs.push({ size, data: Buffer.from(r.data, "base64") });
}
ws.close();
browser.kill();

// ICO container with PNG-compressed images (supported since Windows Vista).
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach(({ size, data }, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size === 256 ? 0 : size, e);
  header.writeUInt8(size === 256 ? 0 : size, e + 1);
  header.writeUInt16LE(1, e + 4); // colour planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(data.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += data.length;
});
writeFileSync(join(assets, "icon.ico"), Buffer.concat([header, ...pngs.map((p) => p.data)]));
console.log(`Wrote icon.ico (${SIZES.join(", ")} px)`);
process.exit(0);
