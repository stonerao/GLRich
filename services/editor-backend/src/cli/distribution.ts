import { Controller, Get, Injectable, Param, Res, StreamableFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Response } from 'express';
import { z } from 'zod';
import { CliEnvelope, CliExceptionFilter, cliError, cliInput } from './protocol';

const version = z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/);
const sha256 = z.string().regex(/^[a-f\d]{64}$/);
const maxArchiveBytes = 2 * 1024 * 1024;
const manifestSchema = z.object({
  version,
  protocolVersion: z.number().int().positive(),
  node: z.string().regex(/^>=\d+\.\d+\.\d+$/),
  archive: z.string(),
  bytes: z.number().int().positive().max(maxArchiveBytes),
  sha256,
  files: z.record(z.string(), sha256),
});

function releaseUnavailable() {
  return cliError(404, 'CLI_RELEASE_UNAVAILABLE', '当前实例未提供该 CLI 版本');
}

async function readBoundedFile(path: string, limit: number) {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error('Invalid CLI release file');
    return await file.readFile();
  } finally {
    await file.close();
  }
}

@Injectable()
export class CliDistribution {
  private readonly root = resolve(process.env.GLRICH_CLI_RELEASES_ROOT || 'cli-releases');

  private async readManifestFile(path: string) {
    const content = await readBoundedFile(path, 64 * 1024).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw releaseUnavailable();
      throw error;
    });
    return JSON.parse(content.toString('utf8')) as unknown;
  }

  async readRelease(requestedVersion?: string) {
    const selected = requestedVersion === undefined
      ? z.object({ version }).parse(await this.readManifestFile(join(this.root, 'current.json'))).version
      : cliInput(version, requestedVersion);
    const release = join(this.root, selected);
    const manifest = manifestSchema.parse(await this.readManifestFile(join(release, 'manifest.json')));
    if (manifest.version !== selected || manifest.archive !== `GLRich-CLI-${selected}.zip`) {
      throw new Error('CLI release manifest does not match its directory');
    }
    const content = await readBoundedFile(join(release, manifest.archive), maxArchiveBytes);
    const digest = createHash('sha256').update(content).digest();
    if (content.length !== manifest.bytes || digest.toString('hex') !== manifest.sha256) {
      throw new Error('Invalid CLI release archive digest or length');
    }
    const path = `/api/cli/v1/distribution/${selected}`;
    return {
      data: { ...manifest, manifestPath: path + '/manifest', downloadPath: path + '/download' },
      content,
      digest,
    };
  }
}

@Controller('api/cli/v1/distribution')
@UseFilters(CliExceptionFilter)
export class CliDistributionController {
  constructor(private readonly distribution: CliDistribution) {}

  @Get()
  @UseInterceptors(CliEnvelope)
  async current() {
    return (await this.distribution.readRelease()).data;
  }

  @Get(':version/manifest')
  @UseInterceptors(CliEnvelope)
  async manifest(@Param('version') version: string) {
    return (await this.distribution.readRelease(version)).data;
  }

  @Get(':version/download')
  async download(@Param('version') version: string, @Res({ passthrough: true }) response: Response) {
    const { data, content, digest } = await this.distribution.readRelease(version);
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable, no-transform');
    response.setHeader('Content-Digest', 'sha-256=:' + digest.toString('base64') + ':');
    return new StreamableFile(content, {
      type: 'application/zip',
      disposition: `attachment; filename="${data.archive}"`,
      length: data.bytes,
    });
  }
}
