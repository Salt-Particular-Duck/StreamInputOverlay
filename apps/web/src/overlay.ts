/** The OBS browser source: draws one layout and lights keys as the agent reports them. */
import { DEFAULT_LAYOUT_ID } from "@sio/core";
import { connectAgent } from "./client";
import { createOverlayView, type OverlayView } from "./overlay-view";

const container = document.getElementById("overlay")!;
const notice = document.getElementById("notice")!;
const layoutId = new URLSearchParams(location.search).get("layout") ?? DEFAULT_LAYOUT_ID;

let view: OverlayView | undefined;

connectAgent(
  layoutId,
  (msg) => {
    if (msg.type === "hello") {
      // A fresh connection starts with nothing pressed.
      view = createOverlayView(container, msg.layout);
      notice.hidden = true;
    } else if (msg.type === "input") {
      for (const e of msg.events) view?.handle(e);
    } else {
      notice.textContent = msg.message;
      notice.hidden = false;
    }
  },
  (status) => {
    // Never leave a key lit while disconnected: its release may never arrive.
    if (status !== "open") view?.releaseAll();
    container.classList.toggle("offline", status !== "open");
  },
);
