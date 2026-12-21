import type { Readable } from 'node:stream';

export type ArchiveSource = Uint8Array | (() => Readable);
export function fileSource(filePath: string, signal?: AbortSignal): ArchiveSource;
export function sourceBytes(source: ArchiveSource): Promise<Uint8Array>;
export function writeArchive(destination: string, files: Record<string, ArchiveSource>, signal?: AbortSignal): Promise<void>;
