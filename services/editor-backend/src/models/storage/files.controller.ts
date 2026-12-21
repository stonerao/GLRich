import {
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import type { ModelPrincipal } from '../access.service';
import { ModelReadAuthGuard } from '../read-auth.guard';
import { ModelFileAccessService } from './access.service';
import { ModelDependenciesService } from './dependencies.service';

@Controller('models')
@UseGuards(ModelReadAuthGuard)
export class ModelFilesController {
  constructor(
    private readonly access: ModelFileAccessService,
    private readonly dependencies: ModelDependenciesService,
  ) {}

  @Get(':id/access')
  createAccess(
    @Param('id') id: string,
    @Query('filename') filename: string,
    @Req() req: Request & { user?: ModelPrincipal },
    @Query('version') version?: string,
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.access.createAccessUrl(id, filename, version, {
      principal: req.user,
      share: shareCode ? { shareCode, shareToken } : undefined,
    });
  }

  @Get(':id/*filename')
  async file(
    @Param('id') id: string,
    @Param('filename') path: string | string[],
    @Req() request: Request & { user?: ModelPrincipal },
    @Res() response: Response,
    @Query('accessToken') accessToken?: string,
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    const requestedPath = Array.isArray(path) ? path.join('/') : path;
    const versioned = /^versions\/([^/]+)\/(.+)$/.exec(requestedPath);
    const authorized = await this.access.authorize(
      id,
      versioned?.[2] || requestedPath,
      versioned?.[1],
      {
        principal: request.user,
        accessToken,
        share: shareCode ? { shareCode, shareToken } : undefined,
      },
    );
    const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
    const location = this.dependencies.resolveAuthorizedLocation(
      authorized.model,
      authorized.reference,
      method,
    );
    const etag = `"${authorized.reference.sha256}"`;
    response.set({
      'Content-Type': location.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      ETag: etag,
    });
    // 桌面只允许在站点再次鉴权并核验版本后读取缓存，分享和匿名访问不落盘。
    if (versioned && authorized.reader.kind === 'user')
      response.setHeader('X-GLRich-Model-Cache', 'revalidate');
    if (request.get('if-none-match') === etag)
      return response.status(304).end();
    if (location.localPath) return response.sendFile(location.localPath);
    const headers: Record<string, string> = {};
    for (const name of ['range', 'if-modified-since']) {
      const value = request.get(name);
      if (value) headers[name] = value;
    }
    const transport = new AbortController();
    const cancel = () => transport.abort();
    const deadline = setTimeout(cancel, 300_000);
    deadline.unref();
    response.once('close', cancel);
    try {
      const upstream = await fetch(location.signedUrl!, {
        method,
        headers,
        signal: transport.signal,
      }).catch(() => { throw new ServiceUnavailableException('COS 模型文件暂时无法读取'); });
      if (![200, 206, 304, 416].includes(upstream.status)) {
        await upstream.body?.cancel();
        if (upstream.status === 404)
          throw new NotFoundException('模型文件不存在');
        throw new ServiceUnavailableException('COS 模型文件读取失败');
      }
      response.status(upstream.status);
      for (const name of [
        'content-length',
        'content-range',
        'accept-ranges',
        'last-modified',
      ]) {
        const value = upstream.headers.get(name);
        if (value) response.setHeader(name, value);
      }
      if (!upstream.body || request.method === 'HEAD') {
        await upstream.body?.cancel();
        response.end();
        return;
      }
      const stream = Readable.fromWeb(
        upstream.body as ReadableStream<Uint8Array>,
      );
      // 慢链路按连续没有数据的时长超时，不截断仍在传输的大模型。
      stream.on('data', () => deadline.refresh());
      try {
        await pipeline(stream, response, { signal: transport.signal });
      } catch {
        response.destroy();
      }
    } finally {
      response.off('close', cancel);
      clearTimeout(deadline);
    }
  }
}
