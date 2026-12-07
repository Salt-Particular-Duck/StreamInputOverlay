import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  peInfo,
  SUBSYSTEM_CONSOLE,
  SUBSYSTEM_GUI,
  setSubsystem,
  stripSignature,
} from "../scripts/pe.mjs";
import { createZip } from "../scripts/zip.mjs";

describe("stripSignature", () => {
  // node.exe is a real, signed PE file on every machine that runs these tests.
  const node = readFileSync(process.execPath);
  const signed = peInfo(node).signatureBytes;

  it.runIf(process.platform === "win32" && signed > 0)(
    "removes the certificate table and its directory entry",
    () => {
      const stripped = stripSignature(node);
      expect(peInfo(stripped).signatureBytes).toBe(0);
      expect(stripped.length).toBe(node.length - signed);
      expect(stripSignature(stripped).length).toBe(stripped.length); // idempotent
    },
  );

  it("rejects files that are not PE executables", () => {
    expect(() => stripSignature(Buffer.from("not an exe at all, just text"))).toThrow(/PE/);
  });
});

describe("setSubsystem", () => {
  const node = readFileSync(process.execPath);

  it.runIf(process.platform === "win32")("makes node.exe a GUI program and back", () => {
    expect(peInfo(node).subsystem).toBe(SUBSYSTEM_CONSOLE);
    const gui = setSubsystem(node, SUBSYSTEM_GUI);
    expect(peInfo(gui).subsystem).toBe(SUBSYSTEM_GUI);
    expect(gui.length).toBe(node.length);
    expect(peInfo(node).subsystem).toBe(SUBSYSTEM_CONSOLE); // the input is not changed
    expect(setSubsystem(gui, SUBSYSTEM_CONSOLE).equals(node)).toBe(true);
  });

  it("rejects files that are not PE executables", () => {
    expect(() => setSubsystem(Buffer.from("not an exe"), SUBSYSTEM_GUI)).toThrow(/PE/);
  });
});

/** Reads a zip back through its central directory. */
function readZip(zip: Buffer) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let p = zip.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const nameLen = zip.readUInt16LE(p + 28);
    const name = zip.subarray(p + 46, p + 46 + nameLen).toString();
    const local = zip.readUInt32LE(p + 42);
    const size = zip.readUInt32LE(p + 20);
    const dataStart = local + 30 + zip.readUInt16LE(local + 26);
    out[name] = inflateRawSync(zip.subarray(dataStart, dataStart + size)).toString();
    p += 46 + nameLen;
  }
  return out;
}

describe("createZip", () => {
  it("writes entries that read back intact", () => {
    const files = [
      { name: "pkg/README.txt", data: Buffer.from("hello\r\n".repeat(100)) },
      { name: "pkg/licenses/empty.txt", data: Buffer.alloc(0) },
    ];
    expect(readZip(createZip(files))).toEqual({
      "pkg/README.txt": "hello\r\n".repeat(100),
      "pkg/licenses/empty.txt": "",
    });
  });
});
