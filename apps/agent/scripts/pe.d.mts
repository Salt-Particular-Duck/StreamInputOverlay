export const SUBSYSTEM_GUI: 2;
export const SUBSYSTEM_CONSOLE: 3;
export function setSubsystem(buf: Buffer, subsystem: number): Buffer;
export function stripSignature(buf: Buffer): Buffer;
export function peInfo(buf: Buffer): {
  signatureBytes: number;
  subsystem: number;
  fileDescription: string | undefined;
  productName: string | undefined;
  fileVersion: string | undefined;
};
