/** Start page: lists layouts with a preview, their overlay URL and the OBS source size. */
import { PRESETS } from "@sio/core";
import { createOverlayView, overlaySizePx } from "./overlay-view";

const list = document.getElementById("layouts")!;

for (const layout of PRESETS) {
  const url = `${location.origin}/overlay.html?layout=${encodeURIComponent(layout.id)}`;
  const size = overlaySizePx(layout);

  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card-head";
  const name = document.createElement("h3");
  name.textContent = layout.name;
  const dims = document.createElement("span");
  dims.className = "size";
  dims.textContent = `${size.width} × ${size.height} px`;
  head.append(name, dims);

  // A static preview: drawn from the layout only, it never connects to the agent.
  const preview = document.createElement("div");
  preview.className = "preview";
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  preview.append(overlay);
  createOverlayView(overlay, layout);

  const row = document.createElement("div");
  row.className = "url-row";
  const input = document.createElement("input");
  input.readOnly = true;
  input.value = url;
  input.addEventListener("focus", () => input.select());
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy URL";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = "Copied";
    } catch {
      input.select();
      copy.textContent = "Press Ctrl+C";
    }
    setTimeout(() => (copy.textContent = "Copy URL"), 1500);
  });
  row.append(input, copy);

  card.append(head, preview, row);
  list.append(card);
}
