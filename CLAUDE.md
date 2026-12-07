# StreamInputOverlay

TypeScript monorepo (npm workspaces, Node 22+) for an OBS overlay that shows live keyboard
and mouse input. See README.md for layout and usage.

## Commands

- `npm install`: install
- `npm test`: Vitest (all workspaces)
- `npm run typecheck`: tsc per workspace
- `npm run format`: Prettier
- `npm run dev`: agent + Vite dev server
- `npm run agent -- serve [--demo]`: agent only; `--demo` plays scripted input with no hook
- `npm run build:exe`: single-file exe via Node SEA (`apps/agent/scripts/build-exe.mjs`)
- `npm run release`: typecheck, test, build the exe, then package `release/` (zip, notices, checksums)
- `node apps/agent/scripts/make-icon.mjs`: re-render `apps/agent/assets/icon.ico` (exe and tray
  icon) from `icon.png`, or from `icon.svg` when there is no PNG

## Layout

- `packages/core`: event types, key labels, layouts and presets, message protocol.
- `apps/agent`: input hook (uiohook-napi), local HTTP + WebSocket server, CLI.
- `apps/web`: Vite pages (plain TypeScript). The editor will use Preact.
  - `index.html`: start page (layout previews, overlay URLs, OBS steps). Never connects.
  - `overlay.html`: the OBS browser source. Shows only what is held right now.
  - `editor.html` (`src/editor/`): Preact layout editor. Editing logic is pure functions in
    `src/editor/model.ts` (tested); `main.tsx` is the UI. Its key presses are browser events.
  - `debug.html`: lists raw events. **Dev only**: keep it out of `SHIPPED_PAGES` in
    `vite.config.ts`; the agent also refuses it (`DEV_ONLY_PAGES`).
- Key positions live in `packages/core/src/geometry.ts` (standard ANSI board, in key units).
- Themes live in `packages/core/src/theme.ts`. Every theme value is validated (hex colours,
  listed fonts, clamped numbers) before it becomes a CSS custom property; keep it that way.
- Saved layouts: `apps/agent/src/layouts.ts`, one JSON file per layout in
  `%LOCALAPPDATA%StreamInputOverlaylayouts` (`SIO_CONFIG_DIR` overrides). API:
  `GET /api/layouts`, `GET|PUT|DELETE /api/layouts/<id>`. Writes need a loopback `Origin`.
  Saving pushes a new `hello` to overlays showing that layout (live update).

## Privacy rules (the product depends on these)

The agent reads global input, so it must never look or act like a keylogger.

- Never store input: no event logs, history files, or debug output containing key events.
  Don't add `console.log` of events, even temporarily.
- Events carry W3C `KeyboardEvent.code` IDs (`KeyW`), never typed characters or modifier state.
- Mouse movement leaves the agent as deltas (`dx`, `dy`), summed per frame. Never send the
  cursor's screen position. Movement comes from Windows Raw Input (`apps/agent/src/rawmouse.ts`
  via koffi, parsing in `rawinput.ts`) so it works in games that lock the cursor; the fallback
  is cursor deltas (`createMovementTracker` in `apps/agent/src/uiohook.ts`).
- The agent drops every event the client's layout does not show (`layoutShows`) before
  sending. Don't add a mode that sends all input.
- The server binds to 127.0.0.1 only and rejects non-loopback Host and Origin headers.
- No outbound network connections from the agent: no telemetry, no update checks that send data.
- Only read input. Never call uiohook's `keyTap` or `keyToggle`.

## Code rules

- `packages/core` must stay free of Node and DOM APIs.
- Treat all messages and layout files as untrusted: parsers return `null` or drop bad
  entries, and never throw on unknown fields, event kinds or message types.
- Tests must not need real input. Use `FakeSource`, and don't import `uiohook-napi` or
  `koffi` in tests.
- Code must stay erasable TypeScript (`erasableSyntaxOnly`): no enums, namespaces or
  constructor parameter properties.
- Windows is the only target platform for now. The release is a single `.exe`.
- The exe is a GUI-subsystem program (set in `build-exe.mjs`): no console window. It runs in
  the tray (`apps/agent/src/tray.ts`); errors and `--help` go to message boxes. Run from
  source it keeps its console. The tray icon is the visible sign that input is being read:
  never run the exe without it. All Win32 FFI declarations live in `apps/agent/src/win32.ts`.

## Release rules

- Bump the version in the root `package.json` and `AGENT_VERSION` together; the build checks.
- Shipped third-party licences live in `third_party/licenses/`. libuiohook (inside the
  uiohook-napi addon) is LGPL-3.0: keep the native addon a separate, replaceable file under
  `%LOCALAPPDATA%\StreamInputOverlay\native` rather than linking it into anything else.
- Never ship a modified exe that still carries Node's original signature.
