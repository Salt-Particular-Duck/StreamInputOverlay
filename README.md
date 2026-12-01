# StreamInputOverlay

A customizable OBS overlay that shows your keyboard and mouse input live on stream.

> **Status: early development.** Nothing is usable yet. This README describes the planned design.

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

## Using it in OBS (planned)

1. Start the agent. It runs in the system tray.
2. Open the editor at the local address the agent shows, choose or build a layout, and copy
   its overlay URL.
3. In OBS, add a **Browser** source and paste the URL.
4. Set the width and height shown in the editor for that layout.

The overlay has a transparent background and reconnects on its own if the agent restarts.

## Tech stack

| Piece | Choice |
| --- | --- |
| Language | TypeScript, Node 22, npm workspaces |
| Input capture | [`uiohook-napi`](https://github.com/SnosMe/uiohook-napi) |
| Agent server | Node HTTP + WebSocket, bound to `127.0.0.1` |
| Overlay page | Vite + plain TypeScript |
| Layout editor | Vite + Preact |
| Tests | Vitest with recorded event fixtures |
| Packaging | Single `.exe` via Node SEA (fallback: `@yao-pkg/pkg`) |

Planned layout:

```
apps/agent      input hook, local server, tray icon
apps/web        overlay page and layout editor
packages/core   shared event types, layout schema, key maps, presets
themes/         built-in themes
```

## Platform

Windows only for now.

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
