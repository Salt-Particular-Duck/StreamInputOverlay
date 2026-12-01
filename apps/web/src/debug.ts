/** Debug page: shows what the agent sends for a layout. Everything stays in page memory. */
import {
  buttonLabel,
  DEFAULT_LAYOUT_ID,
  type InputEvent,
  keyLabel,
  type Layout,
  MOUSE_BUTTONS,
  PRESETS,
} from "@sio/core";
import { type AgentConnection, connectAgent } from "./client";

const MAX_LOG = 50;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>("layout");
const statusEl = $("status");
const keysEl = $("keys");
const mouseEl = $("mouse");
const logEl = $("log");

const chipFor = new Map<string, HTMLElement>();
let connection: AgentConnection | undefined;

function chip(parent: HTMLElement, id: string, label: string) {
  const el = document.createElement("span");
  el.className = "chip";
  el.textContent = label;
  el.title = id;
  parent.append(el);
  chipFor.set(id, el);
}

function render(layout: Layout) {
  chipFor.clear();
  keysEl.replaceChildren();
  mouseEl.replaceChildren();
  for (const k of layout.keys) chip(keysEl, `key:${k}`, keyLabel(k));
  if (!layout.keys.length) keysEl.textContent = "None in this layout";
  if (layout.mouse.buttons)
    for (const b of MOUSE_BUTTONS) chip(mouseEl, `button:${b}`, buttonLabel(b));
  if (layout.mouse.wheel) {
    chip(mouseEl, "wheel:up", "Wheel ↑");
    chip(mouseEl, "wheel:down", "Wheel ↓");
  }
}

function flash(id: string) {
  const el = chipFor.get(id);
  if (!el) return;
  el.classList.add("down");
  setTimeout(() => el.classList.remove("down"), 150);
}

function describe(e: InputEvent): string {
  switch (e.kind) {
    case "key":
      return `${e.key} ${e.down ? "down" : "up"}`;
    case "button":
      return `mouse ${e.button} ${e.down ? "down" : "up"}`;
    case "wheel":
      return `wheel dx=${e.dx} dy=${e.dy}`;
    case "move":
      return `move dx=${e.dx} dy=${e.dy}`;
  }
}

function handle(e: InputEvent) {
  if (e.kind === "key") chipFor.get(`key:${e.key}`)?.classList.toggle("down", e.down);
  if (e.kind === "button") chipFor.get(`button:${e.button}`)?.classList.toggle("down", e.down);
  if (e.kind === "wheel" && e.dy !== 0) flash(e.dy < 0 ? "wheel:up" : "wheel:down");

  const li = document.createElement("li");
  li.textContent = describe(e);
  logEl.prepend(li);
  while (logEl.childElementCount > MAX_LOG) logEl.lastElementChild?.remove();
}

function start(layoutId: string) {
  connection?.close();
  logEl.replaceChildren();
  connection = connectAgent(
    layoutId,
    (msg) => {
      if (msg.type === "hello") render(msg.layout);
      else if (msg.type === "input") msg.events.forEach(handle);
      else statusEl.textContent = msg.message;
    },
    (status) => {
      statusEl.textContent = status === "open" ? "connected" : status;
      statusEl.dataset.status = status;
    },
  );
}

const params = new URLSearchParams(location.search);
const initial = params.get("layout") ?? DEFAULT_LAYOUT_ID;
for (const p of PRESETS) select.add(new Option(p.name, p.id, false, p.id === initial));
select.addEventListener("change", () => {
  params.set("layout", select.value);
  history.replaceState(null, "", `?${params}`);
  start(select.value);
});
start(initial);
