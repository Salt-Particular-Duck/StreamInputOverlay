/**
 * Mouse movement from Windows Raw Input, through the koffi FFI.
 *
 * A hidden message-only window registers for raw mouse input (RIDEV_INPUTSINK, so it arrives
 * while other apps, such as games, have focus). Its message queue is polled from the main
 * thread and the movement is summed per poll. Only movement is read: never the cursor's
 * position, buttons or anything else, and nothing is stored.
 *
 * This module only ever reads input; it never sends any.
 */
import { createRawMouseReader, RAW_HEADER_SIZE, RAW_MOUSE_SIZE } from "./rawinput";

type Koffi = typeof import("koffi");

const WM_INPUT = 0x00ff;
const PM_REMOVE = 0x0001;
const RID_INPUT = 0x10000003;
const RIDEV_REMOVE = 0x00000001;
const RIDEV_INPUTSINK = 0x00000100;
const HID_USAGE_PAGE_GENERIC = 0x01;
const HID_USAGE_GENERIC_MOUSE = 0x02;
/** Parent handle that makes a message-only window. */
const HWND_MESSAGE = -3;
const SM_CXSCREEN = 0;
const SM_CYSCREEN = 1;
const SM_CXVIRTUALSCREEN = 78;
const SM_CYVIRTUALSCREEN = 79;
const READ_FAILED = 0xffffffff;

/** How often the window's queue is drained, in milliseconds. */
const POLL_MS = 8;
/** Most records handled per poll, so a flood can never stall the agent. */
const MAX_RECORDS_PER_POLL = 4096;

interface Msg {
  hwnd?: unknown;
  message?: number;
  wParam?: number | bigint;
  lParam?: number | bigint;
}

interface User32 {
  CreateWindowExW(...args: unknown[]): unknown;
  DestroyWindow(hwnd: unknown): number;
  RegisterRawInputDevices(device: object, count: number, size: number): number;
  PeekMessageW(msg: Msg, hwnd: unknown, min: number, max: number, remove: number): number;
  DefWindowProcW(hwnd: unknown, msg: number, w: number | bigint, l: number | bigint): unknown;
  GetRawInputData(
    handle: number | bigint,
    command: number,
    data: Uint8Array,
    size: number[],
    headerSize: number,
  ): number;
  GetSystemMetrics(index: number): number;
  deviceSize: number;
}

let user32: User32 | undefined;

/** Declares the user32 functions once; koffi's named types can only be defined once. */
async function loadUser32(): Promise<User32> {
  if (user32) return user32;
  const koffi: Koffi["default"] = (await import("koffi")).default;
  const lib = koffi.load("user32.dll");
  const device = koffi.struct("SIO_RAWINPUTDEVICE", {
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
  user32 = {
    CreateWindowExW: lib.func(
      "void * __stdcall CreateWindowExW(uint32_t exStyle, const char16_t *cls, " +
        "const char16_t *name, uint32_t style, int x, int y, int w, int h, intptr_t parent, " +
        "void *menu, void *instance, void *param)",
    ),
    DestroyWindow: lib.func("int __stdcall DestroyWindow(void *hwnd)"),
    RegisterRawInputDevices: lib.func(
      "int __stdcall RegisterRawInputDevices(SIO_RAWINPUTDEVICE *devices, uint32_t count, " +
        "uint32_t size)",
    ),
    PeekMessageW: lib.func(
      "int __stdcall PeekMessageW(_Out_ SIO_MSG *msg, void *hwnd, uint32_t min, " +
        "uint32_t max, uint32_t remove)",
    ),
    DefWindowProcW: lib.func(
      "intptr_t __stdcall DefWindowProcW(void *hwnd, uint32_t msg, uintptr_t w, intptr_t l)",
    ),
    GetRawInputData: lib.func(
      "uint32_t __stdcall GetRawInputData(intptr_t handle, uint32_t command, " +
        "_Out_ uint8_t *data, _Inout_ uint32_t *size, uint32_t headerSize)",
    ),
    GetSystemMetrics: lib.func("int __stdcall GetSystemMetrics(int index)"),
    deviceSize: koffi.sizeof(device),
  };
  return user32;
}

export interface RawMouseInput {
  stop(): void;
}

/**
 * Starts reading raw mouse movement, calling `onMove` with the movement summed over each
 * poll (in the device's own units, before Windows pointer speed and acceleration).
 * Rejects if raw input can't be set up; the caller then falls back to cursor movement.
 */
export async function startRawMouse(
  onMove: (dx: number, dy: number) => void,
): Promise<RawMouseInput> {
  const api = await loadUser32();
  const hwnd = api.CreateWindowExW(0, "STATIC", "", 0, 0, 0, 0, 0, HWND_MESSAGE, null, null, null);
  if (!hwnd) throw new Error("Could not create the raw input window.");
  const register = (flags: number, target: unknown) =>
    api.RegisterRawInputDevices(
      {
        usUsagePage: HID_USAGE_PAGE_GENERIC,
        usUsage: HID_USAGE_GENERIC_MOUSE,
        dwFlags: flags,
        hwndTarget: target,
      },
      1,
      api.deviceSize,
    );
  if (!register(RIDEV_INPUTSINK, hwnd)) {
    api.DestroyWindow(hwnd);
    throw new Error("Could not register for raw mouse input.");
  }

  const read = createRawMouseReader((virtualDesktop) => ({
    width: api.GetSystemMetrics(virtualDesktop ? SM_CXVIRTUALSCREEN : SM_CXSCREEN),
    height: api.GetSystemMetrics(virtualDesktop ? SM_CYVIRTUALSCREEN : SM_CYSCREEN),
  }));
  const record = Buffer.alloc(RAW_MOUSE_SIZE + 16);
  const msg: Msg = {};

  const poll = () => {
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < MAX_RECORDS_PER_POLL; i++) {
      if (!api.PeekMessageW(msg, hwnd, WM_INPUT, WM_INPUT, PM_REMOVE)) break;
      const lParam = msg.lParam ?? 0;
      const size = [record.byteLength];
      const n = api.GetRawInputData(lParam, RID_INPUT, record, size, RAW_HEADER_SIZE);
      if (n !== READ_FAILED && n > 0) {
        const move = read(record.subarray(0, n));
        if (move) {
          dx += move.dx;
          dy += move.dy;
        }
      }
      // Lets Windows release the raw input record.
      api.DefWindowProcW(hwnd, WM_INPUT, msg.wParam ?? 0, lParam);
    }
    if (dx !== 0 || dy !== 0) onMove(dx, dy);
  };
  const timer = setInterval(poll, POLL_MS);
  timer.unref();

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      register(RIDEV_REMOVE, null);
      api.DestroyWindow(hwnd);
    },
  };
}
