import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ModelReadAuthGuard } from '../../models/read-auth.guard';
import type { ResourcePrincipal } from '../access.service';
import { ResourceFileAccessService } from './access.service';
import type { ResourcePart } from './types';

@Controller('w3d-api/resources')
@UseGuards(ModelReadAuthGuard)
export class ResourceFilesController {
  constructor(private readonly access: ResourceFileAccessService) {}

  private role(value: string): ResourcePart {
    if (value !== 'file' && value !== 'thumbnail')
      throw new BadRequestException('资源文件类型无效');
    return value;
  }

  @Get('resolve-access')
  resolveAccess(
    @Query('url') url: string,
    @Req() req: Request & { user?: ResourcePrincipal },
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    if (typeof url !== 'string') throw new BadRequestException('缺少资源 URL');
    return this.access.resolveAccess(url, {
      principal: req.user,
      share: shareCode ? { shareCode, shareToken } : undefined,
    });
  }

  @Get('fonts/:id/css')
  fontCss(
    @Param('id') id: string,
    @Req() req: Request & { user?: ResourcePrincipal },
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.access.fontCss(id, {
      principal: req.user,
      share: shareCode ? { shareCode, shareToken } : undefined,
    });
  }

  @Get(':id/versions/:version/:role/access')
  createAccess(
    @Param('id') id: string,
    @Param('version') version: string,
    @Param('role') role: string,
    @Req() req: Request & { user?: ResourcePrincipal },
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    return this.access.createAccessUrl(id, version, this.role(role), {
      principal: req.user,
      share: shareCode ? { shareCode, shareToken } : undefined,
    });
  }

  @Get(':id/versions/:version/:role')
  async file(
    @Param('id') id: string,
    @Param('version') version: string,
    @Param('role') role: string,
    @Req() req: Request & { user?: ResourcePrincipal },
    @Res() response: Response,
    @Query('accessToken') accessToken?: string,
    @Query('shareCode') shareCode?: string,
    @Headers('x-share-token') shareToken?: string,
  ) {
    const bytes = await this.access.read(id, version, this.role(role), {
      principal: req.user,
      accessToken,
      share: shareCode ? { shareCode, shareToken } : undefined,
    });
    const etag = `"${bytes.reference.sha256}"`;
    response.set({
      'Content-Type': bytes.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'Accept-Ranges': 'bytes',
      ETag: etag,
    });
    if (req.get('if-none-match') === etag) return response.status(304).end();
    const range = req.get('range');
    let start = 0;
    let end = bytes.data.length - 1;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match && (match[1] || match[2])) {
        start = match[1]
          ? Number(match[1])
          : Math.max(0, bytes.data.length - Number(match[2]));
        end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
      } else start = -1;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start > end ||
        start >= bytes.data.length
      )
        return response
          .status(416)
          .set('Content-Range', `bytes */${bytes.data.length}`)
          .end();
      response
        .status(206)
        .set('Content-Range', `bytes ${start}-${end}/${bytes.data.length}`);
    }
    response.set('Content-Length', String(end - start + 1));
    return req.method === 'HEAD'
      ? response.end()
      : response.send(bytes.data.subarray(start, end + 1));
  }
}
