import { Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { getW3DRuntimePaths } from '../config/runtime-paths';

export interface VideoMetadata {
  name: string;
  size: number;
  contentType: string;
  streamUrl: string;
  directUrl: string;
  supportsRange: boolean;
}

export interface ParsedRange {
  start: number;
  end: number;
  contentLength: number;
}

@Injectable()
export class VideoService {
  private readonly videoRoot = this.resolveVideoRoot();

  listVideos(): VideoMetadata[] {
    if (!fs.existsSync(this.videoRoot)) return [];

    return fs
      .readdirSync(this.videoRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && this.isSupportedVideo(entry.name))
      .map((entry) => this.getVideoMetadata(entry.name));
  }

  getVideoMetadata(filename = 'test.mp4'): VideoMetadata {
    const filePath = this.resolveVideoPath(filename);
    const stats = fs.statSync(filePath);
    const safeName = path.basename(filename);

    return {
      name: safeName,
      size: stats.size,
      contentType: this.getContentType(safeName),
      streamUrl: `/api/video/stream/${encodeURIComponent(safeName)}`,
      directUrl: `/video/${encodeURIComponent(safeName)}`,
      supportsRange: true,
    };
  }

  resolveVideoPath(filename = 'test.mp4'): string {
    const safeName = path.basename(filename);
    if (!this.isSupportedVideo(safeName)) {
      throw new NotFoundException('Unsupported video file');
    }

    const filePath = path.resolve(this.videoRoot, safeName);
    if (!filePath.startsWith(this.videoRoot + path.sep)) {
      throw new NotFoundException('Invalid video path');
    }
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException(`Video file not found: ${safeName}`);
    }
    return filePath;
  }

  getContentType(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.webm') return 'video/webm';
    if (ext === '.ogg' || ext === '.ogv') return 'video/ogg';
    return 'video/mp4';
  }

  createReadStream(filename: string, range?: { start: number; end: number }) {
    return fs.createReadStream(this.resolveVideoPath(filename), range);
  }

  parseRange(rangeHeader: string | undefined, fileSize: number): ParsedRange | null {
    if (!rangeHeader) return null;

    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) return null;

    const rawStart = match[1];
    const rawEnd = match[2];
    if (!rawStart && !rawEnd) return null;

    let start = rawStart ? Number.parseInt(rawStart, 10) : 0;
    let end = rawEnd ? Number.parseInt(rawEnd, 10) : fileSize - 1;

    if (!rawStart && rawEnd) {
      const suffixLength = Number.parseInt(rawEnd, 10);
      if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
      start = Math.max(fileSize - suffixLength, 0);
      end = fileSize - 1;
    }

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start ||
      start >= fileSize
    ) {
      return null;
    }

    end = Math.min(end, fileSize - 1);
    return {
      start,
      end,
      contentLength: end - start + 1,
    };
  }

  private isSupportedVideo(filename: string): boolean {
    return ['.mp4', '.webm', '.ogg', '.ogv'].includes(path.extname(filename).toLowerCase());
  }

  private resolveVideoRoot(): string {
    const candidates = [
      path.join(getW3DRuntimePaths().publicRoot, 'video'),
      path.resolve(process.cwd(), 'packages', 'editor-backend', 'public', 'video'),
      path.resolve(__dirname, '..', '..', 'public', 'video'),
    ];

    return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
  }
}
