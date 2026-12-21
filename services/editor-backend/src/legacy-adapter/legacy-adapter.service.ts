import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

@Injectable()
export class LegacyAdapterService {
  private readonly logger = new Logger(LegacyAdapterService.name);

  constructor(private readonly configService: ConfigService) {}

  isProxyEnabled(): boolean {
    return this.configService.get<string>('LEGACY_API_PROXY_ENABLED') === 'true';
  }

  hasBaseUrl(): boolean {
    return Boolean(this.getLegacyBaseUrl());
  }

  private getLegacyBaseUrl(): string {
    return (
      this.configService.get<string>('LEGACY_API_BASE_URL')?.replace(/\/$/, '') ||
      ''
    );
  }

  private getTimeoutMs(): number {
    const raw = this.configService.get<string>('LEGACY_API_TIMEOUT_MS') || '10000';
    const parsed = Number(raw);
    if (Number.isNaN(parsed) || parsed <= 0) {
      return 10000;
    }
    return parsed;
  }

  async forward(req: Request, res: Response) {
    const legacyBaseUrl = this.getLegacyBaseUrl();
    if (!legacyBaseUrl) {
      return res.status(500).json({
        success: false,
        message: '未配置 LEGACY_API_BASE_URL，无法转发到旧后台',
      });
    }

    const targetUrl = `${legacyBaseUrl}${req.originalUrl}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.getTimeoutMs());

    try {
      const headers = this.buildForwardHeaders(req);
      const init: RequestInit = {
        method: req.method,
        headers,
        signal: controller.signal,
      };

      if (!['GET', 'HEAD'].includes(req.method.toUpperCase())) {
        init.body = this.buildBody(req) as BodyInit;
      }

      const response = await fetch(targetUrl, init);
      const body = await response.arrayBuffer();

      res.status(response.status);
      this.copyResponseHeaders(response, res);
      return res.send(Buffer.from(body));
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      this.logger.error(`转发到旧后台失败: ${req.method} ${req.originalUrl} -> ${message}`);
      return res.status(502).json({
        success: false,
        message: '旧后台转发失败',
        detail: message,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private buildForwardHeaders(req: Request): Record<string, string> {
    const headers: Record<string, string> = {};
    Object.entries(req.headers).forEach(([key, value]) => {
      if (value === undefined) {
        return;
      }

      const lowerKey = key.toLowerCase();
      if (['host', 'content-length', 'connection'].includes(lowerKey)) {
        return;
      }

      headers[key] = Array.isArray(value) ? value.join(',') : String(value);
    });

    return headers;
  }

  private copyResponseHeaders(source: globalThis.Response, res: Response) {
    source.headers.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (['content-encoding', 'transfer-encoding', 'connection'].includes(lowerKey)) {
        return;
      }
      res.setHeader(key, value);
    });
  }

  private buildBody(req: Request): string | Uint8Array | undefined {
    if (req.body === undefined || req.body === null) {
      return undefined;
    }

    if (Buffer.isBuffer(req.body)) {
      return new Uint8Array(req.body);
    }

    if (typeof req.body === 'string') {
      return req.body;
    }

    return JSON.stringify(req.body);
  }
}
