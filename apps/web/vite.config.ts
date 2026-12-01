import { resolve } from "node:path";
import { defineConfig } from "vite";

const agent = `127.0.0.1:${process.env.SIO_PORT ?? 4646}`;

/**
 * Pages that ship in the build (and so in the release exe). The debug page (debug.html)
 * lists raw input events, so it is deliberately left out: it is served by `npm run dev` only.
 */
export const SHIPPED_PAGES = {
  index: resolve(import.meta.dirname, "index.html"),
  overlay: resolve(import.meta.dirname, "overlay.html"),
  editor: resolve(import.meta.dirname, "editor.html"),
};

export default defineConfig({
  // The editor uses Preact through the automatic JSX runtime.
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  build: {
    rolldownOptions: { input: SHIPPED_PAGES },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/ws": { target: `ws://${agent}`, ws: true },
      "/api": { target: `http://${agent}` },
    },
  },
});
