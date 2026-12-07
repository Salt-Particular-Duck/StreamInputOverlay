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
import { type Msg, win32 } from "./win32";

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
  const api = await win32();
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
      api.rawInputDeviceSize,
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
