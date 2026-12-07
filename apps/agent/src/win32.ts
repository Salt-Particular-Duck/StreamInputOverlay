/**
 * The Win32 functions the agent calls through the koffi FFI, declared once per process
 * (koffi's named types can only be defined once). Loaded lazily, so tests and non-Windows
 * code never touch koffi.
 *
 * Only functions for reading raw mouse movement, the tray icon and its menu, and message
 * boxes. Nothing here sends input.
 */
type Koffi = (typeof import("koffi"))["default"];

/** Handles and pointers as koffi passes them: opaque values, null for NULL. */
export type Handle = unknown;
export type WParam = number | bigint;
export type LParam = number | bigint;

export interface Msg {
  hwnd?: Handle;
  message?: number;
  wParam?: WParam;
  lParam?: LParam;
}

export interface Point {
  x?: number;
  y?: number;
}

/** NOTIFYICONDATAW, with only the fields the tray uses. */
export interface NotifyIconData {
  cbSize: number;
  hWnd: Handle;
  uID: number;
  uFlags: number;
  uCallbackMessage?: number;
  hIcon?: Handle;
  szTip?: string;
  szInfo?: string;
  szInfoTitle?: string;
  dwInfoFlags?: number;
}

export type WindowProc = (hwnd: Handle, msg: number, wParam: WParam, lParam: LParam) => LParam;

export interface Win32 {
  koffi: Koffi;
  // Windows and messages
  RegisterClassExW(cls: object): number;
  CreateWindowExW(
    exStyle: number,
    cls: string,
    name: string,
    style: number,
    x: number,
    y: number,
    w: number,
    h: number,
    parent: number | bigint,
    menu: Handle,
    instance: Handle,
    param: Handle,
  ): Handle;
  DestroyWindow(hwnd: Handle): number;
  PeekMessageW(msg: Msg, hwnd: Handle, min: number, max: number, remove: number): number;
  DispatchMessageW(msg: Msg): LParam;
  PostMessageW(hwnd: Handle, msg: number, w: WParam, l: LParam): number;
  DefWindowProcW(hwnd: Handle, msg: number, w: WParam, l: LParam): LParam;
  RegisterWindowMessageW(name: string): number;
  SetForegroundWindow(hwnd: Handle): number;
  GetModuleHandleW(name: string | null): Handle;
  // Raw input
  RegisterRawInputDevices(device: object, count: number, size: number): number;
  GetRawInputData(
    handle: LParam,
    command: number,
    data: Uint8Array,
    size: number[],
    headerSize: number,
  ): number;
  GetSystemMetrics(index: number): number;
  // Tray icon and menu
  Shell_NotifyIconW(message: number, data: NotifyIconData): number;
  ExtractIconExW(
    file: string,
    index: number,
    large: Handle,
    small: Handle[],
    count: number,
  ): number;
  LoadIconW(instance: Handle, name: number): Handle;
  DestroyIcon(icon: Handle): number;
  CreatePopupMenu(): Handle;
  AppendMenuW(menu: Handle, flags: number, id: number, text: string | null): number;
  SetMenuDefaultItem(menu: Handle, item: number, byPosition: number): number;
  TrackPopupMenu(
    menu: Handle,
    flags: number,
    x: number,
    y: number,
    reserved: number,
    hwnd: Handle,
    rect: Handle,
  ): number;
  DestroyMenu(menu: Handle): number;
  GetCursorPos(point: Point): number;
  // Dialogs
  MessageBoxW(hwnd: Handle, text: string, caption: string, type: number): number;
  // Sizes and callbacks
  rawInputDeviceSize: number;
  notifyIconDataSize: number;
  wndClassSize: number;
  /** Wraps a JS function as a window procedure pointer. Keep it for the window's lifetime. */
  windowProc(fn: WindowProc): unknown;
}

let loaded: Promise<Win32> | undefined;

export function win32(): Promise<Win32> {
  loaded ??= load();
  return loaded;
}

async function load(): Promise<Win32> {
  const koffi: Koffi = (await import("koffi")).default;
  const user32 = koffi.load("user32.dll");
  const shell32 = koffi.load("shell32.dll");
  const kernel32 = koffi.load("kernel32.dll");

  const rawInputDevice = koffi.struct("SIO_RAWINPUTDEVICE", {
    usUsagePage: "uint16_t",
    usUsage: "uint16_t",
    dwFlags: "uint32_t",
    hwndTarget: "void *",
  });
  koffi.struct("SIO_POINT", { x: "int32_t", y: "int32_t" });
  koffi.struct("SIO_MSG", {
    hwnd: "void *",
    message: "uint32_t",
    wParam: "uintptr_t",
    lParam: "intptr_t",
    time: "uint32_t",
    pt: "SIO_POINT",
    lPrivate: "uint32_t",
  });
  const wndProc = koffi.proto(
    "intptr_t __stdcall SIO_WNDPROC(void *hwnd, uint32_t msg, uintptr_t w, intptr_t l)",
  );
  const wndClass = koffi.struct("SIO_WNDCLASSEXW", {
    cbSize: "uint32_t",
    style: "uint32_t",
    lpfnWndProc: koffi.pointer(wndProc),
    cbClsExtra: "int",
    cbWndExtra: "int",
    hInstance: "void *",
    hIcon: "void *",
    hCursor: "void *",
    hbrBackground: "void *",
    lpszMenuName: "const char16_t *",
    lpszClassName: "const char16_t *",
    hIconSm: "void *",
  });
  const notifyIconData = koffi.struct("SIO_NOTIFYICONDATAW", {
    cbSize: "uint32_t",
    hWnd: "void *",
    uID: "uint32_t",
    uFlags: "uint32_t",
    uCallbackMessage: "uint32_t",
    hIcon: "void *",
    szTip: koffi.array("char16_t", 128, "String"),
    dwState: "uint32_t",
    dwStateMask: "uint32_t",
    szInfo: koffi.array("char16_t", 256, "String"),
    uVersion: "uint32_t",
    szInfoTitle: koffi.array("char16_t", 64, "String"),
    dwInfoFlags: "uint32_t",
    guidItem: koffi.array("uint8_t", 16),
    hBalloonIcon: "void *",
  });

  return {
    koffi,
    RegisterClassExW: user32.func("uint16_t __stdcall RegisterClassExW(SIO_WNDCLASSEXW *cls)"),
    CreateWindowExW: user32.func(
      "void * __stdcall CreateWindowExW(uint32_t exStyle, const char16_t *cls, " +
        "const char16_t *name, uint32_t style, int x, int y, int w, int h, intptr_t parent, " +
        "void *menu, void *instance, void *param)",
    ),
    DestroyWindow: user32.func("int __stdcall DestroyWindow(void *hwnd)"),
    PeekMessageW: user32.func(
      "int __stdcall PeekMessageW(_Out_ SIO_MSG *msg, void *hwnd, uint32_t min, " +
        "uint32_t max, uint32_t remove)",
    ),
    DispatchMessageW: user32.func("intptr_t __stdcall DispatchMessageW(SIO_MSG *msg)"),
    PostMessageW: user32.func(
      "int __stdcall PostMessageW(void *hwnd, uint32_t msg, uintptr_t w, intptr_t l)",
    ),
    DefWindowProcW: user32.func(
      "intptr_t __stdcall DefWindowProcW(void *hwnd, uint32_t msg, uintptr_t w, intptr_t l)",
    ),
    RegisterWindowMessageW: user32.func(
      "uint32_t __stdcall RegisterWindowMessageW(const char16_t *name)",
    ),
    SetForegroundWindow: user32.func("int __stdcall SetForegroundWindow(void *hwnd)"),
    GetModuleHandleW: kernel32.func("void * __stdcall GetModuleHandleW(const char16_t *name)"),
    RegisterRawInputDevices: user32.func(
      "int __stdcall RegisterRawInputDevices(SIO_RAWINPUTDEVICE *devices, uint32_t count, " +
        "uint32_t size)",
    ),
    GetRawInputData: user32.func(
      "uint32_t __stdcall GetRawInputData(intptr_t handle, uint32_t command, " +
        "_Out_ uint8_t *data, _Inout_ uint32_t *size, uint32_t headerSize)",
    ),
    GetSystemMetrics: user32.func("int __stdcall GetSystemMetrics(int index)"),
    Shell_NotifyIconW: shell32.func(
      "int __stdcall Shell_NotifyIconW(uint32_t message, SIO_NOTIFYICONDATAW *data)",
    ),
    ExtractIconExW: shell32.func(
      "uint32_t __stdcall ExtractIconExW(const char16_t *file, int index, void *large, " +
        "_Out_ void **small, uint32_t count)",
    ),
    LoadIconW: user32.func("void * __stdcall LoadIconW(void *instance, intptr_t name)"),
    DestroyIcon: user32.func("int __stdcall DestroyIcon(void *icon)"),
    CreatePopupMenu: user32.func("void * __stdcall CreatePopupMenu()"),
    AppendMenuW: user32.func(
      "int __stdcall AppendMenuW(void *menu, uint32_t flags, uintptr_t id, const char16_t *text)",
    ),
    SetMenuDefaultItem: user32.func(
      "int __stdcall SetMenuDefaultItem(void *menu, uint32_t item, uint32_t byPosition)",
    ),
    TrackPopupMenu: user32.func(
      "int __stdcall TrackPopupMenu(void *menu, uint32_t flags, int x, int y, int reserved, " +
        "void *hwnd, void *rect)",
    ),
    DestroyMenu: user32.func("int __stdcall DestroyMenu(void *menu)"),
    GetCursorPos: user32.func("int __stdcall GetCursorPos(_Out_ SIO_POINT *point)"),
    MessageBoxW: user32.func(
      "int __stdcall MessageBoxW(void *hwnd, const char16_t *text, const char16_t *caption, " +
        "uint32_t type)",
    ),
    rawInputDeviceSize: koffi.sizeof(rawInputDevice),
    notifyIconDataSize: koffi.sizeof(notifyIconData),
    wndClassSize: koffi.sizeof(wndClass),
    windowProc: (fn) => koffi.register(fn, koffi.pointer(wndProc)),
  };
}
