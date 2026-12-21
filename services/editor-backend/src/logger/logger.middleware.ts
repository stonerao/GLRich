import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { LoggerService } from './logger.service';

/**
 * 日志中间件
 * 用于记录所有HTTP请求
 */
@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  constructor(private loggerService: LoggerService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();
    const { method, originalUrl } = req;

    // 调试日志
    if (originalUrl.includes('/w3d-api/resources/upload')) {
      console.log('[Middleware] Upload request received');
      console.log('[Middleware] Body keys:', Object.keys(req.body || {}));
    }

    // 监听响应完成事件
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const statusCode = res.statusCode;

      // 记录请求日志
      this.loggerService.logRequest(method, originalUrl, statusCode, duration);
    });

    next();
  }
}

