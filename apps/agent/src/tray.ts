/**
 * The notification-area (tray) icon: shows that StreamInputOverlay is running and reading
 * input, and is how you open the start page or quit once there is no console window.
 *
 * A hidden window receives the icon's clicks. Its queue is polled from the main thread, and
 * Windows calls the window procedure (a koffi callback) on that same thread.
 */
import { type Handle, type LParam, type Msg, type NotifyIconData, win32 } from "./win32";

const WM_NULL = 0x0000;
const WM_ENDSESSION = 0x0016;
const WM_LBUTTONUP = 0x0202;
const WM_RBUTTONUP = 0x0205;
/** Our own message for clicks on the icon (WM_APP + 1). */
const WM_TRAY = 0x8001;
const PM_REMOVE = 0x0001;

const NIM_ADD = 0;
const NIM_MODIFY = 1;
const NIM_DELETE = 2;
const NIF_MESSAGE = 0x01;
const NIF_ICON = 0x02;
const NIF_TIP = 0x04;
const NIF_INFO = 0x10;
const NIIF_INFO = 0x01;
const NIIF_NOSOUND = 0x10;

const MF_STRING = 0x0000;
const MF_GRAYED = 0x0001;
const MF_SEPARATOR = 0x0800;
const TPM_RIGHTBUTTON = 0x0002;
const TPM_NONOTIFY = 0x0080;
const TPM_RETURNCMD = 0x0100;
const IDI_APPLICATION = 32512;

const CMD_OPEN = 1;
const CMD_QUIT = 2;

/** How often the hidden window's queue is drained, in milliseconds. */
const POLL_MS = 50;
const CLASS_NAME = "StreamInputOverlayTray";
const TIP_MAX = 127;

export interface TrayOptions {
  /** Hover text. */
  tooltip: string;
  /** Greyed first line of the menu, such as the name and version. */
  heading: string;
  /** A .exe or .ico file whose first icon is shown. */
  iconFile: string;
  /** Shown once as a notification when the icon appears. */
  notice?: { title: string; text: string };
  onOpen(): void;
  onQuit(): void;
}

export interface Tray {
  /** Removes the icon. Safe to call more than once, and from an exit handler. */
  stop(): void;
}

let classRegistered = false;

export async function startTray(opts: TrayOptions): Promise<Tray> {
  const api = await win32();
  const instance = api.GetModuleHandleW(null);
  const taskbarCreated = api.RegisterWindowMessageW("TaskbarCreated");

  let hwnd: Handle = null;
  // Clicks are handled after the window procedure returns, never inside it.
  const later = (fn: () => void) => setImmediate(fn);

  const proc = api.windowProc((w, msg, wParam, lParam): LParam => {
    if (msg === WM_TRAY) {
      const event = Number(BigInt(lParam) & 0xffffn);
      if (event === WM_LBUTTONUP) later(opts.onOpen);
      else if (event === WM_RBUTTONUP) later(showMenu);
      return 0;
    }
    if (msg === taskbarCreated && taskbarCreated !== 0) {
      // Explorer restarted and lost every tray icon: add ours back.
      later(() => api.Shell_NotifyIconW(NIM_ADD, iconData(NIF_MESSAGE | NIF_ICON | NIF_TIP)));
      return 0;
    }
    if (msg === WM_ENDSESSION && BigInt(wParam) !== 0n) {
      // Signing out or shutting down: tidy up while we still can.
      opts.onQuit();
      return 0;
    }
    return api.DefWindowProcW(w, msg, wParam, lParam);
  });

  if (!classRegistered) {
    const atom = api.RegisterClassExW({
      cbSize: api.wndClassSize,
      style: 0,
      lpfnWndProc: proc,
      cbClsExtra: 0,
      cbWndExtra: 0,
      hInstance: instance,
      hIcon: null,
      hCursor: null,
      hbrBackground: null,
      lpszMenuName: null,
      lpszClassName: CLASS_NAME,
      hIconSm: null,
    });
    if (!atom) throw new Error("Could not register the tray window class.");
    classRegistered = true;
  }
  // A hidden top-level window (not message-only), so it hears that Explorer restarted.
  hwnd = api.CreateWindowExW(
    0,
    CLASS_NAME,
    "StreamInputOverlay",
    0,
    0,
    0,
    0,
    0,
    0,
    null,
    instance,
    null,
  );
  if (!hwnd) throw new Error("Could not create the tray window.");

  const small: Handle[] = [null];
  const extracted = api.ExtractIconExW(opts.iconFile, 0, null, small, 1) > 0 && small[0];
  const icon = extracted ? small[0] : api.LoadIconW(null, IDI_APPLICATION);

  function iconData(flags: number, extra: Partial<NotifyIconData> = {}): NotifyIconData {
    return {
      cbSize: api.notifyIconDataSize,
      hWnd: hwnd,
      uID: 1,
      uFlags: flags,
      uCallbackMessage: WM_TRAY,
      hIcon: icon,
      szTip: opts.tooltip.slice(0, TIP_MAX),
      ...extra,
    };
  }

  if (!api.Shell_NotifyIconW(NIM_ADD, iconData(NIF_MESSAGE | NIF_ICON | NIF_TIP))) {
    api.DestroyWindow(hwnd);
    if (extracted) api.DestroyIcon(icon);
    throw new Error("Could not add the tray icon.");
  }
  if (opts.notice) {
    api.Shell_NotifyIconW(
      NIM_MODIFY,
      iconData(NIF_INFO, {
        szInfoTitle: opts.notice.title.slice(0, 63),
        szInfo: opts.notice.text.slice(0, 255),
        dwInfoFlags: NIIF_INFO | NIIF_NOSOUND,
      }),
    );
  }

  let stopped = false;
  function showMenu() {
    if (stopped) return;
    const menu = api.CreatePopupMenu();
    if (!menu) return;
    api.AppendMenuW(menu, MF_STRING | MF_GRAYED, 0, opts.heading);
    api.AppendMenuW(menu, MF_SEPARATOR, 0, null);
    api.AppendMenuW(menu, MF_STRING, CMD_OPEN, "Open start page");
    api.AppendMenuW(menu, MF_SEPARATOR, 0, null);
    api.AppendMenuW(menu, MF_STRING, CMD_QUIT, "Quit");
    api.SetMenuDefaultItem(menu, CMD_OPEN, 0);
    // The cursor position only places the menu next to the icon; it is never kept or sent.
    const at: { x?: number; y?: number } = {};
    api.GetCursorPos(at);
    // Without this the menu would not close when you click elsewhere.
    api.SetForegroundWindow(hwnd);
    const cmd = api.TrackPopupMenu(
      menu,
      TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON,
      at.x ?? 0,
      at.y ?? 0,
      0,
      hwnd,
      null,
    );
    api.PostMessageW(hwnd, WM_NULL, 0, 0);
    api.DestroyMenu(menu);
    if (cmd === CMD_OPEN) opts.onOpen();
    else if (cmd === CMD_QUIT) opts.onQuit();
  }

  const msg: Msg = {};
  const poll = () => {
    for (let i = 0; i < 64; i++) {
      if (!api.PeekMessageW(msg, hwnd, 0, 0, PM_REMOVE)) break;
      api.DispatchMessageW(msg);
    }
  };
  const timer = setInterval(poll, POLL_MS);
  timer.unref();

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      api.Shell_NotifyIconW(NIM_DELETE, iconData(0));
      api.DestroyWindow(hwnd);
      if (extracted) api.DestroyIcon(icon);
    },
  };
}

/** Shows a message box: the agent's only way to report errors when it has no console. */
export async function messageBox(text: string, kind: "info" | "error" = "info"): Promise<void> {
  const MB_ICONERROR = 0x10;
  const MB_ICONINFORMATION = 0x40;
  const MB_SETFOREGROUND = 0x10000;
  const api = await win32();
  api.MessageBoxW(
    null,
    text,
    "StreamInputOverlay",
    (kind === "error" ? MB_ICONERROR : MB_ICONINFORMATION) | MB_SETFOREGROUND,
  );
}
