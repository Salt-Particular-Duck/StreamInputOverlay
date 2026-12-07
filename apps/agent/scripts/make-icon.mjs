// Renders the app icon to a multi-size Windows icon (assets/icon.ico) using headless Edge.
// The source is assets/icon.png when it exists (a square image), otherwise assets/icon.svg.
// Run by hand after changing the source; the .ico is committed so the exe build needs no browser.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const assets = resolve(dirname(fileURLToPath(import.meta.url)), "../assets");
const SIZES = [16, 24, 32, 48, 64, 128, 256];
/** Sizes up to this are drawn from SMALL_CROP of a PNG source, where detail is lost. */
const SMALL_MAX = 48;
/**
 * The square of a PNG source shown at small sizes, as fractions of the image (left, top,
 * size). The current icon.png: the head, without the background and shoulders.
 */
const SMALL_CROP = { left: 0.12, top: 0.04, size: 0.7 };

const pngFile = join(assets, "icon.png");
const pageFile = join(tmpdir(), "sio-icon-page.html");
/** Page markup drawing the icon into a 256 x 256 box, whole or cropped. */
function iconHtml(crop) {
  if (!existsSync(pngFile)) {
    const svg = readFileSync(join(assets, "icon.svg"), "utf8");
    return svg.replace("<svg ", '<svg width="256" height="256" ');
  }
  const url = pathToFileURL(pngFile).href;
  const c = crop ?? { left: 0, top: 0, size: 1 };
  const scale = 256 / c.size;
  return (
    `<div style="width:256px;height:256px;background:url(${url}) no-repeat;` +
    `background-size:${scale}px ${scale}px;` +
    `background-position:${-c.left * scale}px ${-c.top * scale}px"></div>`
  );
}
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
let shown;
const show = async (crop) => {
  const key = JSON.stringify(crop ?? null);
  if (shown === key) return;
  shown = key;
  const html = `<html><body style="margin:0;background:transparent">${iconHtml(crop)}</body></html>`;
  // A file page, so a large PNG source is not inlined into a too-long data URL.
  writeFileSync(pageFile, html);
  await send("Page.navigate", {
    url: pathToFileURL(pageFile).href,
  });
  await wait(800);
};

const pngs = [];
for (const size of SIZES) {
  await show(existsSync(pngFile) && size <= SMALL_MAX ? SMALL_CROP : undefined);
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
