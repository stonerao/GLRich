import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, catchError, tap, throwError } from 'rxjs';
import type { Request, Response } from 'express';
import { OperationLogsService } from '../operation-logs.service';

const SENSITIVE_KEYS = new Set([
  'password',
  'oldPassword',
  'newPassword',
  'confirmPassword',
  'token',
  'accessToken',
  'authorization',
  'publicKey',
  'privateKey',
  'fileDataUrl',
  'documentText',
  'extractedText',
  'contentJson',
]);

@Injectable()
export class OperationLogInterceptor implements NestInterceptor {
  constructor(private readonly operationLogsService: OperationLogsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: any }>();
    const response = context.switchToHttp().getResponse<Response>();
    const startedAt = Date.now();
    const path = request.originalUrl || request.url || '';

    if (this.shouldSkip(path, request.method)) {
      return next.handle();
    }

    return next.handle().pipe(
      tap((data) => {
        this.writeLog(request, response, startedAt, true, data).catch(
          () => undefined,
        );
      }),
      catchError((error) => {
        this.writeLog(request, response, startedAt, false, error).catch(
          () => undefined,
        );
        return throwError(() => error);
      }),
    );
  }

  private shouldSkip(path: string, method: string) {
    if (!path.startsWith('/api') && !path.startsWith('/w3d-api')) return true;
    if (path.includes('/operation-log')) return true;
    if (method === 'GET' && path.includes('/auth/getPublicKey')) return true;
    return false;
  }

  private async writeLog(
    request: Request & { user?: any; cli?: { userId: string } },
    response: Response,
    startedAt: number,
    success: boolean,
    payload: any,
  ) {
    const path = request.originalUrl || request.url || '';
    const method = request.method || 'GET';
    const userId =
      request.user?.id ||
      request.user?.userId ||
      request.cli?.userId ||
      this.pickResponseUser(payload)?.id ||
      null;
    const username =
      request.user?.username ||
      this.pickResponseUser(payload)?.username ||
      (request.body?.username ? String(request.body.username) : null);
    const meta = this.resolveOperationMeta(method, path);

    await this.operationLogsService.record({
      userId,
      username,
      module: meta.module,
      action: meta.action,
      description: meta.description,
      method,
      path,
      statusCode: response.statusCode || (success ? 200 : 500),
      success,
      durationMs: Date.now() - startedAt,
      ip: this.resolveIp(request),
      userAgent: String(request.headers['user-agent'] || ''),
      requestBody: this.stringifySafely(
        this.sanitizeRequestBody(path, request.body),
      ),
      responseMessage: isCliPath(path) ? null : this.resolveResponseMessage(payload),
    });
  }

  private pickResponseUser(payload: any) {
    return (
      payload?.data?.userInfo || payload?.user || payload?.data?.user || null
    );
  }

  private resolveOperationMeta(method: string, path: string) {
    const normalized = path.split('?')[0] || path;
    const action = this.resolveAction(method, normalized);
    const module = this.resolveModule(normalized);
    const moduleLabel = this.resolveModuleLabel(module);
    const actionLabel = this.resolveActionLabel(action);

    return {
      module,
      action,
      description: `${actionLabel}${moduleLabel}`,
    };
  }

  private resolveModule(path: string) {
    if (path.includes('/agent')) return 'agent';
    if (path.includes('/auth/login')) return 'auth';
    if (path.includes('/auth/register')) return 'auth';
    if (path.includes('/project')) return 'project';
    if (path.includes('/data-access')) return 'data-access';
    if (path.includes('/component-combination')) return 'component-combination';
    if (path.includes('/custom-component')) return 'custom-component';
    if (path.includes('/resource') || path.includes('/media'))
      return 'resource';
    if (path.includes('/bug-report')) return 'bug-report';
    if (
      path.includes('/organization') ||
      path.includes('/user') ||
      path.includes('/role')
    )
      return 'platform';
    if (path.includes('/project-template')) return 'template';
    if (path.includes('/share')) return 'share';
    return 'system';
  }

  private resolveAction(method: string, path: string) {
    if (path.includes('/auth/login')) return 'login';
    if (path.includes('/auth/register')) return 'register';
    if (path.includes('/logout')) return 'logout';
    if (path.includes('/delete') || method === 'DELETE') return 'delete';
    if (path.includes('/create') || method === 'POST') return 'create';
    if (path.includes('/update') || method === 'PUT' || method === 'PATCH')
      return 'update';
    if (path.includes('/test') || path.includes('/execute')) return 'execute';
    return 'query';
  }

  private resolveModuleLabel(module: string) {
    const labels: Record<string, string> = {
      auth: '账号',
      project: '项目',
      'data-access': '数据接入',
      resource: '资源',
      'bug-report': 'Bug',
      platform: '平台管理',
      template: '模板',
      share: '分享发布',
      agent: 'AI Agent',
      system: '系统',
    };
    return labels[module] || module;
  }

  private resolveActionLabel(action: string) {
    const labels: Record<string, string> = {
      login: '登录',
      register: '注册',
      logout: '退出',
      create: '创建',
      update: '更新',
      delete: '删除',
      execute: '执行',
      query: '访问',
    };
    return labels[action] || action;
  }

  private resolveIp(request: Request) {
    const forwarded = request.headers['x-forwarded-for'];
    if (Array.isArray(forwarded)) return forwarded[0] || null;
    if (forwarded) return forwarded.split(',')[0]?.trim() || null;
    return request.ip || request.socket?.remoteAddress || null;
  }

  private sanitize(value: any): any {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((item) => this.sanitize(item));

    return Object.entries(value).reduce<Record<string, any>>(
      (acc, [key, item]) => {
        if (SENSITIVE_KEYS.has(key)) {
          acc[key] = '******';
          return acc;
        }
        acc[key] = this.sanitize(item);
        return acc;
      },
      {},
    );
  }

  /**
   * Agent 输入和附件内容可能包含业务机密，只记录定位与幂等信息。
   * 详细内容由受权限保护的 Agent Run/Attachment 表承担审计职责。
   */
  private sanitizeRequestBody(path: string, value: any) {
    if (isCliPath(path)) {
      return { redacted: true };
    }
    if (path.includes('/data-access')) {
      return this.sanitize({
        redacted: true,
        accessCode: value?.accessCode,
        sourceType: value?.sourceType,
        mode: value?.mode,
        hasHttpConfig: Boolean(value?.httpConfig || value?.previewConfig?.httpConfig),
        inputParamCount: Array.isArray(value?.inputParams)
          ? value.inputParams.length
          : undefined,
        batchItemCount: Array.isArray(value?.items)
          ? value.items.length
          : undefined,
      });
    }
    if (!path.startsWith('/api/agent')) {
      return this.sanitize(value);
    }

    return this.sanitize({
      redacted: true,
      clientRequestId: value?.clientRequestId,
      scope: value?.scope,
      projectId: value?.projectId,
      conversationId: value?.conversationId,
      pageUid: value?.pageUid,
      attachmentCount: Array.isArray(value?.attachmentIds)
        ? value.attachmentIds.length
        : undefined,
    });
  }

  private stringifySafely(value: any) {
    if (value === undefined || value === null || value === '') return null;
    try {
      const text = JSON.stringify(value);
      return text.length > 5000 ? `${text.slice(0, 5000)}...` : text;
    } catch {
      return String(value);
    }
  }

  private resolveResponseMessage(payload: any) {
    const message =
      payload?.message ||
      payload?.response?.message ||
      payload?.data?.message ||
      payload?.error ||
      payload?.name;
    if (Array.isArray(message)) return message.join('；');
    if (message) return String(message).slice(0, 5000);
    return null;
  }
}

function isCliPath(path: string) {
  return path.startsWith('/api/cli/v1') || path.startsWith('/api/account/cli-keys');
}
