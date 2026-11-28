import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { Readable } from "stream";

/**
 * Minimal streaming ZIP writer (STORE method, no compression).
 *
 * Media files barely compress anyway, so storing them keeps the CPU idle and
 * lets us stream straight from disk with constant memory. Each entry uses a
 * data descriptor (general purpose flag bit 3) so we can emit bytes before the
 * CRC-32 is known.
 */

const CHUNK_SIZE = 64 * 1024;
const MAX_ZIP_SIZE = 0xffffffff - 1024;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(crc: number, chunk: Buffer): number {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < chunk.length; i += 1) {
    c = (CRC_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDos(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    dosTime: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    dosDate: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

export interface ZipEntry {
  name: string;
  path: string;
  size: number;
}

export function createZipStream(entries: ZipEntry[]): Readable {
  const encoder = new TextEncoder();
  const central: Buffer[] = [];
  let offset = 0;

  async function* generate(): AsyncGenerator<Buffer> {
    for (const entry of entries) {
      const nameBytes = Buffer.from(encoder.encode(entry.name));
      const info = await stat(entry.path);
      const { dosTime, dosDate } = toDos(info.mtime ?? new Date());
      const localOffset = offset;

      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4); // version needed
      local.writeUInt16LE(0x0808, 6); // bit 3 = data descriptor, bit 11 = UTF-8 name
      local.writeUInt16LE(0, 8); // method: store
      local.writeUInt16LE(dosTime, 10);
      local.writeUInt16LE(dosDate, 12);
      local.writeUInt32LE(0, 14); // crc (in descriptor)
      local.writeUInt32LE(0, 18); // compressed size (in descriptor)
      local.writeUInt32LE(0, 22); // uncompressed size (in descriptor)
      local.writeUInt16LE(nameBytes.length, 26);
      local.writeUInt16LE(0, 28); // extra length
      yield local;
      yield nameBytes;
      offset += 30 + nameBytes.length;

      let crc = 0;
      let size = 0;
      for await (const piece of createReadStream(entry.path, { highWaterMark: CHUNK_SIZE })) {
        const buffer = piece as Buffer;
        crc = crc32(crc, buffer);
        size += buffer.length;
        yield buffer;
      }
      offset += size;

      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(size, 8);
      descriptor.writeUInt32LE(size, 12);
      yield descriptor;
      offset += 16;

      const directory = Buffer.alloc(46);
      directory.writeUInt32LE(0x02014b50, 0);
      directory.writeUInt16LE(20, 4); // version made by
      directory.writeUInt16LE(20, 6); // version needed
      directory.writeUInt16LE(0x0808, 8);
      directory.writeUInt16LE(0, 10);
      directory.writeUInt16LE(dosTime, 12);
      directory.writeUInt16LE(dosDate, 14);
      directory.writeUInt32LE(crc, 16);
      directory.writeUInt32LE(size, 20);
      directory.writeUInt32LE(size, 24);
      directory.writeUInt16LE(nameBytes.length, 28);
      directory.writeUInt16LE(0, 30); // extra
      directory.writeUInt16LE(0, 32); // comment
      directory.writeUInt16LE(0, 34); // disk start
      directory.writeUInt16LE(0, 36); // internal attrs
      directory.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs (unix 644)
      directory.writeUInt32LE(localOffset, 42);
      central.push(directory, nameBytes);
    }

    const directoryOffset = offset;
    let directorySize = 0;
    for (const part of central) {
      directorySize += part.length;
      yield part;
    }

    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directorySize, 12);
    end.writeUInt32LE(directoryOffset, 16);
    end.writeUInt16LE(0, 20);
    yield end;
  }

  return Readable.from(generate());
}

export function fitsInClassicZip(entries: ZipEntry[]): boolean {
  const total = entries.reduce((sum, entry) => sum + entry.size + entry.name.length + 92, 0);
  return total < MAX_ZIP_SIZE && entries.length < 0xffff;
}
