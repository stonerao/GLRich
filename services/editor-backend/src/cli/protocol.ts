import {
  ArgumentsHost, CallHandler, Catch, ExecutionContext, HttpException,
  Injectable, Logger, type ExceptionFilter, type NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { map } from 'rxjs';
import { z } from 'zod';
import { UploadSlotsBusyException } from '../models/upload/slots.interceptor';
import type { CliCredential } from './entities';

export type CliRequest = Request & {
  user: { id: string };
  cli: CliCredential;
  cliRequestId?: string;
};

export function cliError(status: number, code: string, message: string, details?: unknown) {
  return new HttpException({ code, message, details }, status);
}

export function cliInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw cliError(400, 'INVALID_ARGUMENT', '命令参数无效', {
    issues: result.error.issues.map(({ path, code }) => ({ path, code })),
  });
}

function cliRequestId(request: CliRequest) {
  return request.cliRequestId ??= randomUUID();
}

@Injectable()
export class CliEnvelope implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler<unknown>) {
    const http = context.switchToHttp();
    const requestId = cliRequestId(http.getRequest<CliRequest>());
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return next.handle().pipe(map((data) => ({ ok: true, requestId, data })));
  }
}

const commonErrors: Record<number, [string, string]> = {
  400: ['INVALID_ARGUMENT', '命令参数无效'],
  401: ['CLI_AUTH_REQUIRED', '需要有效凭据'],
  403: ['CLI_SCOPE_DENIED', '没有该操作所需权限'],
  404: ['RESOURCE_NOT_FOUND', '目标不存在或当前账号不可见'],
  409: ['PROJECT_CONFLICT', '工程状态冲突'],
  413: ['INPUT_TOO_LARGE', '上传文件超过大小限制'],
  429: ['RATE_LIMITED', '请求过于频繁，请稍后再试'],
  500: ['INTERNAL_ERROR', 'CLI 服务错误'],
  503: ['SERVICE_UNAVAILABLE', '服务暂时不可用，请稍后再试'],
};

@Catch()
export class CliExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(CliExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const requestId = cliRequestId(host.switchToHttp().getRequest<CliRequest>());
    const response = host.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const payload = exception instanceof HttpException ? exception.getResponse() : null;
    const fields = payload && typeof payload === 'object'
      ? payload as { code?: string; message?: string; details?: unknown; expectedRevision?: number; currentRevision?: number }
      : {};
    const uploadBusy = exception instanceof UploadSlotsBusyException;
    const [defaultCode, defaultMessage] = uploadBusy
      ? ['UPLOAD_BUSY', '实例上传繁忙，请稍后重试'] : commonErrors[status] ?? commonErrors[500];
    if (uploadBusy) response.setHeader('Retry-After', '1');
    if (status >= 500 && !uploadBusy) this.logger.error(`CLI request failed: ${requestId}, ${exception instanceof Error ? exception.name : 'UnknownError'}`);
    const details = fields.details ?? (fields.code === 'PROJECT_REVISION_CONFLICT'
      ? { expectedRevision: fields.expectedRevision, currentRevision: fields.currentRevision }
      : undefined);
    response.status(status).json({
      ok: false, requestId,
      error: {
        code: status >= 500 ? defaultCode : fields.code ?? defaultCode,
        message: status >= 500 || !fields.code ? defaultMessage : fields.message ?? defaultMessage,
        ...(status < 500 && details !== undefined ? { details } : {}),
        retryable: status === 429 || status === 503,
      },
    });
  }
}
