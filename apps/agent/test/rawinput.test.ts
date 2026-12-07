import { describe, expect, it } from "vitest";
import {
  createRawMouseReader,
  MAX_ABSOLUTE_STEP,
  RAW_HEADER_SIZE,
  RAW_MOUSE_SIZE,
} from "../src/rawinput";

/** Builds a 64-bit RAWINPUT mouse record, so no real input or native code is needed. */
function record(x: number, y: number, flags = 0, type = 0): Uint8Array {
  const buf = new Uint8Array(RAW_MOUSE_SIZE);
  const v = new DataView(buf.buffer);
  v.setUint32(0, type, true);
  v.setUint32(4, RAW_MOUSE_SIZE, true);
  v.setUint16(RAW_HEADER_SIZE, flags, true);
  v.setInt32(RAW_HEADER_SIZE + 12, x, true);
  v.setInt32(RAW_HEADER_SIZE + 16, y, true);
  return buf;
}

const ABSOLUTE = 0x01;
const VIRTUAL_DESKTOP = 0x02;
const screen = (virtual: boolean) =>
  virtual ? { width: 3840, height: 1080 } : { width: 1920, height: 1080 };

describe("createRawMouseReader", () => {
  it("passes relative movement through", () => {
    const read = createRawMouseReader(screen);
    expect(read(record(5, -3))).toEqual({ dx: 5, dy: -3 });
    expect(read(record(-120, 40))).toEqual({ dx: -120, dy: 40 });
    expect(read(record(0, 0))).toBeNull();
  });

  it("ignores other devices and short records", () => {
    const read = createRawMouseReader(screen);
    expect(read(record(5, 5, 0, 1))).toBeNull(); // keyboard
    expect(read(record(5, 5).subarray(0, RAW_MOUSE_SIZE - 1))).toBeNull();
  });

  it("reads records at an offset inside a larger buffer", () => {
    const read = createRawMouseReader(screen);
    const big = new Uint8Array(RAW_MOUSE_SIZE + 8);
    big.set(record(7, 9), 8);
    expect(read(big.subarray(8))).toEqual({ dx: 7, dy: 9 });
  });

  it("turns absolute positions into movement, never a position", () => {
    const read = createRawMouseReader(screen);
    expect(read(record(32768, 32768, ABSOLUTE))).toBeNull(); // first report sets the start
    const move = read(record(32768 + 6554, 32768, ABSOLUTE)); // a tenth of the screen
    expect(move?.dx).toBeCloseTo(192, -1);
    expect(move?.dy).toBe(0);
  });

  it("scales absolute positions to the virtual desktop when flagged", () => {
    const read = createRawMouseReader(screen);
    read(record(0, 0, ABSOLUTE | VIRTUAL_DESKTOP));
    const move = read(record(6554, 0, ABSOLUTE | VIRTUAL_DESKTOP));
    expect(move?.dx).toBeCloseTo(384, -1);
  });

  it("drops absolute jumps, such as a pen put down elsewhere", () => {
    const read = createRawMouseReader(() => ({ width: 10000, height: 10000 }));
    read(record(0, 0, ABSOLUTE));
    const far = Math.ceil(((MAX_ABSOLUTE_STEP + 100) / 10000) * 65535);
    expect(read(record(far, 0, ABSOLUTE))).toBeNull();
  });

  it("starts absolute tracking afresh after relative movement", () => {
    const read = createRawMouseReader(screen);
    read(record(0, 0, ABSOLUTE));
    read(record(3, 3));
    expect(read(record(30000, 30000, ABSOLUTE))).toBeNull();
  });
});
