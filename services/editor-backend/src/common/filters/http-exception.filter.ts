import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { LoggerService } from '../../logger/logger.service';

type DiagnosticException = {
  httpDebug?: unknown;
  debug?: unknown;
};

/**
 * 需要原样带给客户端的结构化错误字段。
 *
 * 这些字段由 `ConflictException` 的响应对象携带（如 `projects.service` 的
 * `PROJECT_REVISION_CONFLICT` 带当前版本），客户端要靠它们做可编程处理
 * （识别冲突种类、对齐本地 CAS 令牌）。缺了它们，客户端只能解析人类可读文案。
 * 全部为非敏感标量，不涉及正文与凭据。
 */
const PASSTHROUGH_ERROR_FIELDS = [
  'code',
  'expectedRevision',
  'currentRevision',
  'expectedVersion',
  'currentVersion',
] as const;

const collectPassthroughFields = (exceptionResponse: unknown) => {
  if (!exceptionResponse || typeof exceptionResponse !== 'object') {
    return {};
  }
  const source = exceptionResponse as Record<string, unknown>;
  const collected: Record<string, string | number> = {};
  for (const field of PASSTHROUGH_ERROR_FIELDS) {
    const value = source[field];
    if (typeof value === 'string' || typeof value === 'number') {
      collected[field] = value;
    }
  }
  return collected;
};

/**
 * HTTP exception filter.
 * Captures request exceptions and keeps optional debug data for diagnostics.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private loggerService: LoggerService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = isHttpException ? exception.getResponse() : null;
    const method = request?.method ?? 'UNKNOWN_METHOD';
    const url = request?.originalUrl ?? request?.url ?? 'UNKNOWN_URL';
    const isAgentRequest = String(url).startsWith('/api/agent');
    const diagnosticException: DiagnosticException =
      exception && typeof exception === 'object'
        ? (exception as DiagnosticException)
        : {};
    const message = this.getResponseMessage(exceptionResponse, isHttpException);
    const errorDetails = {
      statusCode: status,
      method,
      url,
      ip: request?.ip,
      userAgent: request?.get?.('user-agent'),
      query: request?.query,
      params: request?.params,
      body: this.redactRequestBody(url, request.body as unknown),
      httpDebug: isAgentRequest ? undefined : diagnosticException.httpDebug,
      debug: isAgentRequest ? undefined : diagnosticException.debug,
    };
    const hasDiagnosticDetails = Boolean(
      diagnosticException.httpDebug || diagnosticException.debug,
    );

    if (status >= 500 || hasDiagnosticDetails) {
      this.loggerService.logError(exception, `${method} ${url}`, errorDetails);
    } else {
      this.loggerService.logClientError(
        `${method} ${url}`,
        status,
        Array.isArray(message) ? message.join('; ') : String(message),
      );
    }

    const payload: Record<string, unknown> = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: url,
      message,
      ...collectPassthroughFields(exceptionResponse),
    };

    if (!isAgentRequest && diagnosticException.debug) {
      payload.debug = diagnosticException.debug;
    }

    if (response.headersSent) {
      return;
    }

    response.status(status).json(payload);
  }

  private getResponseMessage(
    exceptionResponse: string | object | null,
    isHttpException: boolean,
  ): string | string[] {
    if (!isHttpException) {
      return 'Internal server error';
    }

    if (exceptionResponse && typeof exceptionResponse === 'object') {
      const message = (exceptionResponse as Record<string, unknown>).message;
      if (typeof message === 'string') return message;
      if (
        Array.isArray(message) &&
        message.every((item): item is string => typeof item === 'string')
      ) {
        return message;
      }
      return 'Request failed';
    }

    return exceptionResponse ?? 'Request failed';
  }

  private redactSensitiveData(value: unknown): unknown {
    const sensitiveKeys = new Set([
      'authorization',
      'cookie',
      'password',
      'pass',
      'token',
      'accesstoken',
      'refreshtoken',
      'secret',
      'apikey',
    ]);

    if (Array.isArray(value)) {
      return value.map((item) => this.redactSensitiveData(item));
    }

    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, item]) => [
          key,
          sensitiveKeys.has(key.toLowerCase())
            ? '[REDACTED]'
            : this.redactSensitiveData(item),
        ]),
      );
    }

    return value;
  }

  /** Agent 请求只记录定位信息，避免提示词和文档正文进入异常日志。 */
  private redactRequestBody(url: string, value: unknown): unknown {
    if (!String(url).startsWith('/api/agent')) {
      return this.redactSensitiveData(value);
    }

    const body =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : {};
    return this.redactSensitiveData({
      redacted: true,
      clientRequestId: body.clientRequestId,
      scope: body.scope,
      projectId: body.projectId,
      pageUid: body.pageUid,
      attachmentCount: Array.isArray(body.attachmentIds)
        ? body.attachmentIds.length
        : undefined,
    });
  }
}
