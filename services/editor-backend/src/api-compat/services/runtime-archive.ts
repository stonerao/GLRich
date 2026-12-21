import { open, type FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { createHash } from 'node:crypto';
import type { ArchiveSource } from '../../../scripts/runtime-zip.cjs';
export { fileSource, sourceBytes, writeArchive, type ArchiveSource } from '../../../scripts/runtime-zip.cjs';

interface ZipEntry {
  offset: number;
  compressedSize: number;
  method: number;
}

async function readExact(handle: FileHandle, buffer: Buffer, position: number) {
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, position + offset);
    if (!bytesRead) throw new Error('Truncated ZIP file');
    offset += bytesRead;
  }
}

export class RuntimeArchive {
  private constructor(
    private readonly handle: FileHandle,
    private readonly entries: Map<string, ZipEntry>,
  ) {}

  static async open(filePath: string) {
    const handle = await open(filePath, 'r');
    try {
      const { size } = await handle.stat();
      const tail = Buffer.alloc(Math.min(size, 65557));
      await readExact(handle, tail, size - tail.length);
      let end = tail.length - 22;
      while (end >= 0) {
        if (
          tail.readUInt32LE(end) === 0x06054b50 &&
          end + 22 + tail.readUInt16LE(end + 20) === tail.length
        ) break;
        end--;
      }
      if (end < 0) throw new Error('ZIP directory missing');
      const count = tail.readUInt16LE(end + 10);
      const length = tail.readUInt32LE(end + 12);
      const offset = tail.readUInt32LE(end + 16);
      if (
        tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6) ||
        count !== tail.readUInt16LE(end + 8) || count === 0xffff ||
        offset + length !== size - tail.length + end
      ) throw new Error('Unsupported ZIP directory');
      const directory = Buffer.alloc(length);
      await readExact(handle, directory, offset);
      const entries = new Map<string, ZipEntry>();
      let cursor = 0;
      for (let index = 0; index < count; index++) {
        if (directory.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP entry');
        const nameLength = directory.readUInt16LE(cursor + 28);
        const method = directory.readUInt16LE(cursor + 10);
        if (directory.readUInt16LE(cursor + 8) & 1 || ![0, 8].includes(method)) throw new Error('Unsupported ZIP compression');
        const name = directory.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
        if (entries.has(name)) throw new Error(`Duplicate ZIP entry: ${name}`);
        entries.set(name, {
          offset: directory.readUInt32LE(cursor + 42),
          compressedSize: directory.readUInt32LE(cursor + 20),
          method,
        });
        cursor += 46 + nameLength + directory.readUInt16LE(cursor + 30) + directory.readUInt16LE(cursor + 32);
      }
      return new RuntimeArchive(handle, entries);
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async source(name: string): Promise<ArchiveSource> {
    const entry = this.entries.get(name);
    if (!entry) throw new Error(`Runtime entry missing: ${name}`);
    const header = Buffer.alloc(30);
    await readExact(this.handle, header, entry.offset);
    if (header.readUInt32LE(0) !== 0x04034b50) throw new Error('Invalid ZIP local header');
    const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
    return () => {
      if (!entry.compressedSize) return Readable.from([]);
      const handle = this.handle;
      const raw = Readable.from((async function* () {
        let position = start;
        const end = start + entry.compressedSize;
        while (position < end) {
          const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, end - position));
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
          if (!bytesRead) throw new Error('Truncated ZIP entry');
          position += bytesRead;
          yield buffer.subarray(0, bytesRead);
        }
      })());
      if (!entry.method) return raw;
      const inflated = createInflateRaw();
      raw.on('error', error => inflated.destroy(error));
      inflated.on('close', () => raw.destroy());
      return raw.pipe(inflated);
    };
  }

  has(name: string) {
    return this.entries.has(name);
  }

  close() {
    return this.handle.close();
  }

  async sha256(signal?: AbortSignal) {
    const { size } = await this.handle.stat();
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(256 * 1024);
    for (let position = 0; position < size; position += buffer.length) {
      signal?.throwIfAborted();
      const chunk = buffer.subarray(0, Math.min(buffer.length, size - position));
      await readExact(this.handle, chunk, position);
      hash.update(chunk);
    }
    return hash.digest('hex');
  }
}

