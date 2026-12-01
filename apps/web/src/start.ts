/** Start page: lists layouts with a preview, their overlay URL and the OBS source size. */
import { PRESETS } from "@sio/core";
import { editorUrl, type LayoutEntry, listLayouts, overlayUrl } from "./api";
import { createOverlayView, overlaySizePx } from "./overlay-view";

const list = document.getElementById("layouts")!;
const notice = document.getElementById("layouts-notice")!;

function link(text: string, href: string, className = "button secondary") {
  const a = document.createElement("a");
  a.className = className;
  a.href = href;
  a.textContent = text;
  return a;
}

function card({ layout, builtin }: LayoutEntry) {
  const url = overlayUrl(layout.id);
  const size = overlaySizePx(layout);

  const card = document.createElement("article");
  card.className = "card";

  const head = document.createElement("div");
  head.className = "card-head";
  const name = document.createElement("h3");
  name.textContent = layout.name;
  const tag = document.createElement("span");
  tag.className = builtin ? "tag" : "tag mine";
  tag.textContent = builtin ? "Built-in" : "Yours";
  name.append(" ", tag);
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
  input.setAttribute("aria-label", `Overlay URL for ${layout.name}`);
  input.addEventListener("focus", () => input.select());
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "button";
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
  const edit = builtin
    ? link("Customize a copy", editorUrl({ from: layout.id }))
    : link("Edit", editorUrl({ layout: layout.id }));
  row.append(input, copy, edit);

  card.append(head, preview, row);
  return card;
}

async function render() {
  let entries: LayoutEntry[];
  try {
    entries = await listLayouts();
  } catch {
    // Agent not reachable: still show the built-in layouts.
    entries = PRESETS.map((layout) => ({ layout, builtin: true }));
    notice.textContent = "Can't reach StreamInputOverlay, so only built-in layouts are shown.";
    notice.hidden = false;
  }
  // Your layouts first, then the built-in ones.
  entries.sort((a, b) => Number(a.builtin) - Number(b.builtin));
  list.replaceChildren(...entries.map(card));
}

void render();
