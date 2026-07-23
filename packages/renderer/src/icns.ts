/**
 * Encode a modern macOS ICNS container embedding PNG payloads.
 */

export type IcnsIconType =
  | "icp4" // 16
  | "icp5" // 32
  | "icp6" // 64
  | "ic07" // 128
  | "ic08" // 256
  | "ic09" // 512
  | "ic10" // 1024
  | "ic11" // 32 (16@2x)
  | "ic12" // 64 (32@2x)
  | "ic13" // 256 (128@2x)
  | "ic14"; // 512 (256@2x)

export interface IcnsPngEntry {
  type: IcnsIconType;
  png: Uint8Array;
}

const TYPE_SIZE: Record<IcnsIconType, number> = {
  icp4: 16,
  icp5: 32,
  icp6: 64,
  ic07: 128,
  ic08: 256,
  ic09: 512,
  ic10: 1024,
  ic11: 32,
  ic12: 64,
  ic13: 256,
  ic14: 512,
};

function writeFourCC(out: Uint8Array, offset: number, code: string): void {
  if (code.length !== 4) {
    throw new Error(`ICNS FourCC must be 4 chars (got "${code}")`);
  }
  out[offset] = code.charCodeAt(0);
  out[offset + 1] = code.charCodeAt(1);
  out[offset + 2] = code.charCodeAt(2);
  out[offset + 3] = code.charCodeAt(3);
}

function writeU32BE(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value, false);
}

/**
 * Build an `.icns` file from PNG icon entries.
 */
export function encodeIcns(entries: readonly IcnsPngEntry[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error("ICNS requires at least one PNG entry");
  }

  let total = 8;
  for (const entry of entries) {
    total += 8 + entry.png.byteLength;
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  writeFourCC(out, 0, "icns");
  writeU32BE(view, 4, total);

  let offset = 8;
  for (const entry of entries) {
    writeFourCC(out, offset, entry.type);
    const blockSize = 8 + entry.png.byteLength;
    writeU32BE(view, offset + 4, blockSize);
    out.set(entry.png, offset + 8);
    offset += blockSize;
  }

  return out;
}

export function icnsTypeForSize(size: number): IcnsIconType | undefined {
  switch (size) {
    case 16:
      return "icp4";
    case 32:
      return "icp5";
    case 64:
      return "icp6";
    case 128:
      return "ic07";
    case 256:
      return "ic08";
    case 512:
      return "ic09";
    case 1024:
      return "ic10";
    default:
      return undefined;
  }
}

export function expectedIcnsPixelSize(type: IcnsIconType): number {
  return TYPE_SIZE[type];
}
