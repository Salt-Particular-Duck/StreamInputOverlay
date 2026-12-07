/**
 * Reads mouse movement out of a Windows `RAWINPUT` record (64-bit layout).
 *
 * Raw input reports how far the mouse itself moved, not where the cursor went, so it keeps
 * working when a game locks, hides or re-centres the cursor, or the cursor sits at a screen
 * edge. Only movement is read here; buttons and the wheel still come from uiohook.
 *
 * Pure functions, so tests never need the native FFI or real input.
 */

/** `RAWINPUTHEADER` on 64-bit Windows: dwType, dwSize, hDevice, wParam. */
export const RAW_HEADER_SIZE = 24;
/** A full mouse `RAWINPUT` record: the header plus `RAWMOUSE`. */
export const RAW_MOUSE_SIZE = RAW_HEADER_SIZE + 24;

const RIM_TYPEMOUSE = 0;
const MOUSE_MOVE_ABSOLUTE = 0x01;
const MOUSE_VIRTUAL_DESKTOP = 0x02;
/** Absolute devices report 0..65535 across the screen. */
const ABSOLUTE_RANGE = 65535;

/** Largest believable jump from one absolute report to the next, in pixels. */
export const MAX_ABSOLUTE_STEP = 2000;

export interface ScreenSize {
  width: number;
  height: number;
}

/**
 * Turns raw mouse records into movement. Relative devices (ordinary mice) report movement
 * directly. Absolute devices (pen tablets, remote desktop, VMs) report a position, which is
 * turned into movement since the previous report and never passed on.
 *
 * `screen(virtualDesktop)` gives the size absolute positions are scaled to.
 */
export function createRawMouseReader(screen: (virtualDesktop: boolean) => ScreenSize) {
  let lastAbs: { x: number; y: number } | undefined;
  return (record: Uint8Array): { dx: number; dy: number } | null => {
    if (record.byteLength < RAW_MOUSE_SIZE) return null;
    const v = new DataView(record.buffer, record.byteOffset, record.byteLength);
    if (v.getUint32(0, true) !== RIM_TYPEMOUSE) return null;
    const flags = v.getUint16(RAW_HEADER_SIZE, true);
    const x = v.getInt32(RAW_HEADER_SIZE + 12, true);
    const y = v.getInt32(RAW_HEADER_SIZE + 16, true);

    if (!(flags & MOUSE_MOVE_ABSOLUTE)) {
      lastAbs = undefined;
      return x === 0 && y === 0 ? null : { dx: x, dy: y };
    }

    const size = screen((flags & MOUSE_VIRTUAL_DESKTOP) !== 0);
    const px = { x: (x / ABSOLUTE_RANGE) * size.width, y: (y / ABSOLUTE_RANGE) * size.height };
    const prev = lastAbs;
    lastAbs = px;
    if (!prev) return null;
    const dx = Math.round(px.x - prev.x);
    const dy = Math.round(px.y - prev.y);
    if (dx === 0 && dy === 0) return null;
    // A pen lifted and put down elsewhere is a jump, not movement.
    if (Math.abs(dx) > MAX_ABSOLUTE_STEP || Math.abs(dy) > MAX_ABSOLUTE_STEP) return null;
    return { dx, dy };
  };
}
