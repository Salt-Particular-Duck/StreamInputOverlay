# StreamInputOverlay

A customizable OBS overlay that shows your keyboard and mouse input live on stream.

<p align="center">
  <img src="docs/images/overlay-wasd.png" width="480" alt="WASD overlay with W, Shift and the left mouse button held down">
</p>

> **Status: early development.** The agent and the OBS overlay work with three built-in
> layouts and one theme. Customization, the editor and the single-file `.exe` are still to
> come; the feature list below describes the full plan.

## What it does

StreamInputOverlay runs a small agent on your PC that listens for key presses and mouse
buttons, and a web page that draws them. You add that page to OBS as a browser source,
so viewers see exactly what you press. It is built for gameplay, tutorials and speedruns.

Planned features:

- Keyboard layouts: full keyboard, WASD cluster, compact, mouse only, or your own key placement
- Mouse buttons and scroll wheel, with optional movement display (off by default)
- Themes: colours, fonts, borders, opacity, icons and press animations
- A browser-based layout editor with live preview
- Several overlays at once, each with its own URL
- Optional press history strip and keys-per-minute counter
- Ships as a single Windows `.exe` with a tray icon. No Node install needed.

## Examples

Held keys and buttons light up; everything else stays dim. The overlay background is
transparent in OBS (shown here on a dark backdrop).

**WASD cluster** (480 × 324) is the one at the top of this page, with W, Shift and the left
mouse button held.

**Full keyboard** (1032 × 324), with Ctrl+C held:

<img src="docs/images/overlay-keyboard.png" width="100%" alt="Full keyboard overlay with Ctrl and C held">

**Mouse only** (132 × 204), with the right button held and the wheel scrolling down:

<img src="docs/images/overlay-mouse.png" width="150" alt="Mouse-only overlay with the right button held and the lower half of the wheel lit">

**Start page** at http://127.0.0.1:4646, listing each layout with a preview, its overlay URL
and its OBS size:

<img src="docs/images/start-page.png" width="720" alt="Start page with OBS setup steps and the WASD layout card">

## Privacy

A tool that reads global keyboard input has to be trustworthy, so the agent keeps no input
data:

- **Nothing stored.** No event logs, history files, or debug logs that contain keys.
- **No typed text.** Events carry key IDs such as `KeyW`, never characters, so words and
  passwords can't be rebuilt from them.
- **Only layout keys leave the hook.** Keys not shown in your overlay are dropped as they
  arrive.
- **Nothing leaves your PC.** The agent listens on `127.0.0.1` only and makes no outbound
  connections. No telemetry, no update checks that send data.
- **You stay in control.** A pause hotkey, auto-pause when chosen apps (such as a password
  manager) have focus, and a tray icon that shows when capture is live.

The source is open so anyone can check what the hook does. Release builds will be signed.

## How it works

```
Keyboard and mouse
        │
        ▼
┌─ Input agent (tray app) ─────────┐
│  Input hook   (uiohook-napi)     │
│        ▼                         │       ┌──────────────────────┐
│  Event filter (layout keys only) │ ◀──── │ Layout files (JSON)  │ ◀── Layout editor
│        ▼                         │       └──────────────────────┘
│  Local server (127.0.0.1)        │ ────▶  Overlay page (OBS browser source)
└──────────────────────────────────┘  WebSocket
```

## Using it in OBS

Until the `.exe` ships, run it from source (see [Development](#development)):

```sh
npm install
npm run build
npm run agent -- serve
```

1. Open http://127.0.0.1:4646. The start page lists each layout with a preview, its overlay
   URL and its size.
2. Copy the URL for a layout, for example `http://127.0.0.1:4646/overlay.html?layout=wasd`.
3. In OBS, add a **Browser** source and paste the URL.
4. Set the width and height to the size shown for that layout (WASD cluster: 480 × 324).

The overlay has a transparent background, dims while the agent is not running, and
reconnects on its own when it comes back.

Built-in layouts: `wasd` (WASD cluster), `keyboard` (full keyboard with arrows) and
`mouse` (mouse only). All show mouse buttons and the scroll wheel.

## Tech stack

| Piece         | Choice                                                   |
| ------------- | -------------------------------------------------------- |
| Language      | TypeScript, Node 22, npm workspaces                      |
| Input capture | [`uiohook-napi`](https://github.com/SnosMe/uiohook-napi) |
| Agent server  | Node HTTP + WebSocket, bound to `127.0.0.1`              |
| Overlay page  | Vite + plain TypeScript                                  |
| Layout editor | Vite + Preact                                            |
| Tests         | Vitest with recorded event fixtures                      |
| Packaging     | Single `.exe` via Node SEA (fallback: `@yao-pkg/pkg`)    |

Planned layout:

```
apps/agent      input hook, local server, tray icon
apps/web        overlay page and layout editor
packages/core   shared event types, layout schema, key maps, presets
themes/         built-in themes
```

## Platform

Windows only for now.

## Development

Requires Node 22 or later.

```sh
npm install
npm run dev          # agent on 127.0.0.1:4646 + Vite dev server on 127.0.0.1:5173
npm test             # Vitest, no real input needed
npm run typecheck
npm run format
```

Run the agent on its own:

```sh
npm run agent -- serve          # live keyboard and mouse hook
npm run agent -- serve --demo   # scripted input, no hook
```

Build the single-file Windows exe, or a full release:

```sh
npm run build:exe   # apps/agent/dist/StreamInputOverlay.exe
npm run release     # typecheck, test, build, then package into release/
```

The exe embeds the web pages and the input hook's native addon, carries its own name,
version and icon, and has Node's original signature removed (it would be invalid after
modification). Double-clicking it starts the agent and opens the start page.

`npm run release` writes `release/StreamInputOverlay-<version>-win-x64/` and a matching
`.zip`: the exe, a plain-text user guide, `LICENSE.txt`, `THIRD-PARTY-NOTICES.txt`
(generated from what was bundled) and the licence texts, plus `SHA256SUMS.txt`. The version
comes from the root `package.json` and must match `AGENT_VERSION`. Updating Node.js means
updating `third_party/licenses/Node.js-LICENSE.txt` too; the release script checks this.

Release builds are not code-signed yet. Windows SmartScreen will warn on download, and some
managed (work) PCs block new unsigned executables entirely.

With `npm run dev`, the pages are at http://127.0.0.1:5173. The debug page,
http://127.0.0.1:5173/debug.html, shows exactly what the agent sends for a layout. It exists
in development only: the build leaves it out and the agent refuses to serve it. Set
`SIO_PORT` to use a different port.

## Roadmap

1. **Foundation**: monorepo, shared event types, agent with input hook and WebSocket, a debug
   page, and a test `.exe` build checked against antivirus tools.
2. **First overlay**: WASD and full-keyboard presets, mouse buttons and scroll, a default
   theme, OBS setup guide.
3. **Customization**: JSON layout files, theme settings, multiple overlays by URL.
4. **Editor**: drag-and-drop layout editor with live preview and theme export.
5. **Release**: tray app, pause hotkey and auto-pause, signed single-file Windows build,
   press history and keys-per-minute counter.

## License

[MIT](LICENSE)
