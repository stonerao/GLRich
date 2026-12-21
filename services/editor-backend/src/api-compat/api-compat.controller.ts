import {
  All,
  Controller,
  Get,
  Next,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { LegacyAdapterService } from '../legacy-adapter/legacy-adapter.service';

@Controller('api')
export class ApiCompatController {
  constructor(
    private readonly legacyAdapterService: LegacyAdapterService,
    private readonly configService: ConfigService,
  ) {}

  @Get('_compat/health')
  getCompatHealth() {
    return {
      success: true,
      message: 'api-compat 模块已加载',
      proxyEnabled: this.legacyAdapterService.isProxyEnabled(),
      hasBaseUrl: this.legacyAdapterService.hasBaseUrl(),
      processId: process.pid,
      db: {
        host: this.configService.get<string>('DB_HOST') || '',
        port: this.configService.get<string>('DB_PORT') || '',
        database: this.configService.get<string>('DB_DATABASE') || '',
      },
    };
  }

  @All('*path')
  async proxyToLegacy(@Req() req: Request, @Res() res: Response, @Next() next: NextFunction) {
    const requestPath = (req.originalUrl || req.url || '').split('?')[0];
    const localApiPrefixes = [
      '/api/_compat',
      '/api/cli',
      '/api/account/cli-keys',
      '/api/auth',
      '/api/user',
  '/api/project',
  '/api/project-community',
  '/api/project-release',
      '/api/project-share-v2',
      '/api/project-share-link',
      '/api/project-template',
      '/api/project-draft',
      '/api/public/share',
      '/api/public/short-link',
      '/api/ai',
      '/api/dataset',
      '/api/data-service',
      '/api/database-source',
      '/api/media',
      '/api/map',
      '/api/video',
      '/api/share',
      '/api/organization',
      '/api/component',
      '/api/remote-control',
      '/api/data-access',
      '/api/datamodel',
      '/api/data-query',
      '/api/modelGroup',
      '/api/industrial-business',
      '/api/bug-report',
      '/api/operation-log',
    ];

    const isLocalImplementedApi = localApiPrefixes.some(
      (prefix) => requestPath === prefix || requestPath.startsWith(`${prefix}/`),
    );

    if (isLocalImplementedApi) {
      return next();
    }

    if (!this.legacyAdapterService.isProxyEnabled()) {
      return res.status(501).json({
        success: false,
        message:
          '当前接口尚未在 editor-backend 本地实现，且旧后台转发未启用（LEGACY_API_PROXY_ENABLED=false）',
      });
    }

    return this.legacyAdapterService.forward(req, res);
  }
}
