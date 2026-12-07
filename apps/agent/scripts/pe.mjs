// Minimal Windows PE helpers for the exe build: read the Authenticode signature size and
// version strings, and remove a signature table.

/** Offset of the certificate-table (security) entry in the PE data directory. */
function securityEntry(buf) {
  if (buf.readUInt16LE(0) !== 0x5a4d) throw new Error("Not a PE file (no MZ header).");
  const pe = buf.readUInt32LE(0x3c);
  if (buf.readUInt32LE(pe) !== 0x4550) throw new Error("Not a PE file (no PE signature).");
  const optional = pe + 24;
  const magic = buf.readUInt16LE(optional);
  const dataDirs = optional + (magic === 0x20b ? 112 : 96); // PE32+ : PE32
  return dataDirs + 4 * 8; // entry 4 = certificate table
}

/** Windows subsystems: GUI programs get no console window, console programs always do. */
export const SUBSYSTEM_GUI = 2;
export const SUBSYSTEM_CONSOLE = 3;

/** Offset of the Subsystem field in the optional header (the same in PE32 and PE32+). */
function subsystemOffset(buf) {
  securityEntry(buf); // validates the headers
  return buf.readUInt32LE(0x3c) + 24 + 68;
}

/** Returns a copy of the file with its subsystem set (SUBSYSTEM_GUI or SUBSYSTEM_CONSOLE). */
export function setSubsystem(buf, subsystem) {
  const out = Buffer.from(buf);
  out.writeUInt16LE(subsystem, subsystemOffset(out));
  return out;
}

/** Returns a copy of the file with its Authenticode signature table removed. */
export function stripSignature(buf) {
  const entry = securityEntry(buf);
  const offset = buf.readUInt32LE(entry);
  const size = buf.readUInt32LE(entry + 4);
  if (size === 0) return Buffer.from(buf);
  // The certificate table is not mapped into memory and must be the last thing in the file.
  if (offset + size !== buf.length) {
    throw new Error("Signature table is not at the end of the file; refusing to strip it.");
  }
  const out = Buffer.from(buf.subarray(0, offset));
  out.writeUInt32LE(0, entry);
  out.writeUInt32LE(0, entry + 4);
  return out;
}

export function peInfo(buf) {
  const entry = securityEntry(buf);
  // Search only the version resource, not unrelated strings elsewhere in the binary.
  const all = buf.toString("utf16le");
  const start = all.lastIndexOf("VS_VERSION_INFO");
  const text = start >= 0 ? all.slice(start) : "";
  const field = (name) => text.match(new RegExp(`${name}\\u0000+([^\\u0000]+)`))?.[1];
  return {
    signatureBytes: buf.readUInt32LE(entry + 4),
    subsystem: buf.readUInt16LE(subsystemOffset(buf)),
    fileDescription: field("FileDescription"),
    productName: field("ProductName"),
    fileVersion: field("FileVersion"),
  };
}
