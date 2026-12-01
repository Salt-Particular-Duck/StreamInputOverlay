export function stripSignature(buf: Buffer): Buffer;
export function peInfo(buf: Buffer): {
  signatureBytes: number;
  fileDescription: string | undefined;
  productName: string | undefined;
  fileVersion: string | undefined;
};
