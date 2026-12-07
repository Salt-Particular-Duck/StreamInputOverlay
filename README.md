# StreamInputOverlay

A customizable OBS overlay that shows your keyboard and mouse input live on stream.

<p align="center">
  <img src="docs/images/overlay-wasd.png" width="480" alt="WASD overlay with W, Shift and the left mouse button held down">
</p>

> **Status: early development.** Version 0.3.0 ships as a single Windows `.exe` that runs
> in the system tray, with a layout editor, themes and mouse movement direction. See the [Roadmap](#roadmap) for
> what's next.

## What it does

StreamInputOverlay runs a small agent on your PC that listens for key presses and mouse
buttons, and a web page that draws them. You add that page to OBS as a browser source,
so viewers see exactly what you press. It is built for gameplay, tutorials and speedruns.

Features:

- Layouts: full keyboard, WASD cluster, mouse only, or your own key placement
- Mouse buttons, scroll wheel and optional movement direction (off by default)
- Themes: colours with transparency, glow, corner radius, fonts and press animations, with
  export and import
- A browser-based layout editor with live preview
- Several overlays at once, each with its own URL, updating live in OBS when you save
- Runs quietly in the system tray: no window to keep open
- Ships as a single Windows `.exe`. No Node install needed.

## Install

StreamInputOverlay is a single portable `.exe`: there is no setup wizard and nothing to
install alongside it. Requires Windows 10 or 11 (64-bit).

1. Download `StreamInputOverlay-<version>-win-x64.zip` from the
   [latest release](https://github.com/Salt-Particular-Duck/StreamInputOverlay/releases/latest).
2. Unzip it to a folder you'll keep, such as `Documents\StreamInputOverlay`.
3. Double-click `StreamInputOverlay.exe`. Your browser opens the start page at
   http://127.0.0.1:4646, and StreamInputOverlay keeps running in the system tray (the icons
   by the clock) while you stream. There is no window to keep open.

**The tray icon.** Click it to open the start page. Right-click it for a menu that shows the
version and has **Quit**, which stops StreamInputOverlay. Windows may tuck new icons behind
the **^** arrow by the clock; to keep it in view, open **Settings > Personalization >
Taskbar > Other system tray icons** and turn StreamInputOverlay on. Double-clicking the exe
again while it's running just opens the start page.

**"Windows protected your PC".** Release builds are not code-signed yet, so SmartScreen may
warn the first time. Click **More info**, then **Run anyway**. Some work or school PCs block
unsigned programs entirely; that is a policy on that PC, not a problem with the file.

**Check your download (optional).** Compare the hash with `SHA256SUMS.txt` from the release:

```
certutil -hashfile StreamInputOverlay-<version>-win-x64.zip SHA256
```

**Start it with Windows (optional).** Press `Win + R`, type `shell:startup`, and put a
shortcut to `StreamInputOverlay.exe` in the folder that opens.

**Uninstall.** Quit it from the tray icon, then delete the exe and the folder
`%LOCALAPPDATA%\StreamInputOverlay`. That folder holds the helper libraries (keyboard hook
and mouse input) written on first launch and your saved layouts (in `layouts\`), so back those up first if
you want to keep them.

## Update

StreamInputOverlay never checks for updates by itself (it makes no internet connections), so
check the [releases page](https://github.com/Salt-Particular-Duck/StreamInputOverlay/releases)
now and then. To see the version you're running, right-click the tray icon: the first line
of the menu shows it, for example `StreamInputOverlay 0.2.1`. (Versions before 0.3.0 show it
on the first line of their console window instead.)

1. Download the new `StreamInputOverlay-<version>-win-x64.zip` from the
   [latest release](https://github.com/Salt-Particular-Duck/StreamInputOverlay/releases/latest).
2. Close StreamInputOverlay: right-click its tray icon and choose **Quit**. (Versions before
   0.3.0 have a console window instead: close that.)
3. Unzip the new release and copy `StreamInputOverlay.exe` over the old one, in the same
   folder. Keeping the same folder means a startup shortcut keeps working.
4. Start `StreamInputOverlay.exe` again.

Your saved layouts, overlay URLs and OBS sources carry over: layouts are kept in
`%LOCALAPPDATA%\StreamInputOverlay\layouts`, not next to the exe. OBS sources reconnect by
themselves once it's running again, so there's nothing to change in OBS. If a page such as
the start page or the editor was already open in your browser, refresh it to load the new
version.

**Clean up (optional).** Each version writes its helper libraries to
`%LOCALAPPDATA%\StreamInputOverlay\native`, and older copies stay there after an update.
While StreamInputOverlay is closed you can delete the whole `native` folder; the next launch
writes fresh copies. Don't delete the `layouts` folder.

**Going back to an older version.** Download it from the
[releases page](https://github.com/Salt-Particular-Duck/StreamInputOverlay/releases) and
replace the exe the same way. Your layouts still open, but the older version ignores any
settings it doesn't know about, and saving a layout there removes them.

## Set it up in OBS

1. With StreamInputOverlay running, open http://127.0.0.1:4646. The start page lists each
   layout with a preview, its overlay URL and its size.
2. Click **Copy URL** for a layout, for example
   `http://127.0.0.1:4646/overlay.html?layout=wasd`.
3. In OBS, click **+** under Sources, choose **Browser**, and paste the URL.
4. Set the width and height to the size shown for that layout (WASD cluster: 480 × 324).

The overlay has a transparent background, dims while StreamInputOverlay is closed, and
reconnects on its own when it comes back, so the OBS source never needs refreshing.

To run from source instead of the exe, see [Development](#development).

Built-in layouts: `wasd` (WASD cluster), `keyboard` (full keyboard with arrows) and
`mouse` (mouse only). All show mouse buttons and the scroll wheel.

## Customize a layout

<img src="docs/images/editor.png" width="100%" alt="Layout editor: keys on a grid in the middle, key and mouse settings on the left, theme settings on the right">

On the start page, click **Customize a copy** on a built-in layout, or **New layout**. The
editor opens with a live preview drawn exactly as OBS will show it.

- **Keys.** Drag keys anywhere on the grid; arrow keys nudge the selected key (Shift for a
  whole key) and Delete removes it. Add a key by clicking **Press a key to add it** and
  pressing it, or pick one from the list. Give any key a custom label and size.
- **Mouse.** Turn the buttons and scroll wheel on or off, and drag the mouse into place.
  Turn on **Movement direction** to show which way the mouse is moving: a dot in the mouse
  leans in that direction, further the faster you move. It is off by default. It reads the
  mouse itself (Windows Raw Input), not the cursor, so it also works in games that lock and
  re-centre the cursor (most shooters).
- **Theme.** Start from a preset (Midnight blue, Light, Neon, NiX, Minimal), then change key and
  pressed colours (with transparency), glow, corner radius, font, text size, animation
  speed and overall size. **Export theme** saves it as a file; **Import theme** loads one.
- **Try it.** Press keys while the editor is open to see them light up. This uses the
  browser's own key events, not the input hook.

Click **Save**. Each layout gets its own overlay URL, so you can run several overlays at
once. Saving updates any OBS source already showing that layout straight away, with no
refresh. Layouts are stored as JSON files in `%LOCALAPPDATA%\StreamInputOverlay\layouts`;
they hold appearance settings only, never input.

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
- **No cursor position.** With movement direction turned on, the overlay gets only how far
  the mouse moved each frame, never where the cursor is on screen.
- **Nothing leaves your PC.** The agent listens on `127.0.0.1` only and makes no outbound
  connections. No telemetry, no update checks that send data.
- **You stay in control.** Capture only runs while StreamInputOverlay's tray icon is showing;
  choose **Quit** from its menu to stop.

The source is open so anyone can check what the hook does. Release builds will be signed.

## How it works

```
Keyboard and mouse
        │
        ▼
┌─ Input agent ────────────────────┐
│  Input hook   (uiohook-napi)     │
│        ▼                         │       ┌──────────────────────┐
│  Event filter (layout keys only) │ ◀──── │ Layout files (JSON)  │ ◀── Layout editor
│        ▼                         │       └──────────────────────┘
│  Local server (127.0.0.1)        │ ────▶  Overlay page (OBS browser source)
└──────────────────────────────────┘  WebSocket
```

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
apps/agent      input hook, local server, exe build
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

**Done**

- **0.1.0: foundation and first overlay.** Agent with the input hook and local WebSocket
  server, WASD, full-keyboard and mouse-only layouts, default theme, OBS setup on the start
  page, and a single-file Windows `.exe` (Defender scan clean).
- **0.2.0: customization and editor.** Saved layouts with their own overlay URLs and live
  updates in OBS, a drag-and-drop layout editor, themes with presets, export and import, and
  optional mouse movement direction.
- **0.3.0: system tray.** Runs in the tray with no console window; click the icon for the
  start page, right-click to quit. Mouse movement reads the mouse itself (Windows Raw
  Input), so it works in games that lock the cursor. Clearer movement indicator, the NiX
  theme preset and a new app icon.

**Next**

- **New icon.** A permanent app and tray icon to replace the interim one.
- **1.0.0: signed release.** A code-signed exe, so Windows SmartScreen no longer warns when
  you first run it.

Ideas and bug reports are welcome in
[Issues](https://github.com/Salt-Particular-Duck/StreamInputOverlay/issues).

## License

[MIT](LICENSE)
