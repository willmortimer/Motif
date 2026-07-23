/**
 * Encode a multi-resolution Windows/web ICO from PNG buffers.
 * Uses PNG-compressed icon entries (Vista+).
 */

export interface IcoPngEntry {
  width: number;
  height: number;
  png: Uint8Array;
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value, true);
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value, true);
}

/**
 * Build an `.ico` container from PNG payloads.
 * Width/height must be 1–256 (0 means 256 in the directory entry).
 */
export function encodeIco(entries: readonly IcoPngEntry[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error("ICO requires at least one PNG entry");
  }

  const headerSize = 6;
  const entrySize = 16;
  const directoryBytes = headerSize + entries.length * entrySize;
  let dataOffset = directoryBytes;
  const offsets: number[] = [];
  let total = directoryBytes;

  for (const entry of entries) {
    if (entry.width < 1 || entry.height < 1 || entry.width > 256 || entry.height > 256) {
      throw new Error(
        `ICO entry size must be 1–256 (got ${entry.width}×${entry.height})`,
      );
    }
    offsets.push(dataOffset);
    dataOffset += entry.png.byteLength;
    total += entry.png.byteLength;
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  writeU16(view, 0, 0); // reserved
  writeU16(view, 2, 1); // type = icon
  writeU16(view, 4, entries.length);

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    const base = headerSize + i * entrySize;
    out[base] = entry.width === 256 ? 0 : entry.width;
    out[base + 1] = entry.height === 256 ? 0 : entry.height;
    out[base + 2] = 0; // color palette
    out[base + 3] = 0; // reserved
    writeU16(view, base + 4, 1); // color planes
    writeU16(view, base + 6, 32); // bit count
    writeU32(view, base + 8, entry.png.byteLength);
    writeU32(view, base + 12, offsets[i]!);
    out.set(entry.png, offsets[i]!);
  }

  return out;
}
