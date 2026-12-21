import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Request } from 'express';
import { rm } from 'node:fs/promises';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MAX_AGENT_ATTACHMENT_REQUEST_BYTES } from './agent-attachment.constants';
import { isAgentAttachmentTempPath } from './agent-attachment-upload';

type AgentAttachmentUploadRequest = Request & {
  files?: Express.Multer.File[];
};

/** 在 Multer 读取请求体之前拒绝缺失或超限的 Content-Length。 */
@Injectable()
export class AgentAttachmentContentLengthInterceptor
  implements NestInterceptor
{
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const rawLength = request.headers['content-length'];
    if (!rawLength) {
      throw new BadRequestException('上传附件必须提供 Content-Length');
    }
    const contentLength = Number(rawLength);
    if (!Number.isSafeInteger(contentLength) || contentLength < 1) {
      throw new BadRequestException('Content-Length 无效');
    }
    if (contentLength > MAX_AGENT_ATTACHMENT_REQUEST_BYTES) {
      throw new PayloadTooLargeException('附件请求总大小不能超过 50MB');
    }
    return next.handle();
  }
}

/** 请求成功或失败后清理仍留在 .tmp 的文件。 */
@Injectable()
export class AgentAttachmentTempCleanupInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<AgentAttachmentUploadRequest>();
    return next.handle().pipe(
      finalize(() => {
        const files = Array.isArray(request.files) ? request.files : [];
        const cleanupTasks = files
          .map((file) => file.path)
          .filter(isAgentAttachmentTempPath)
          .map((filePath) => rm(filePath, { force: true }));
        void Promise.allSettled(cleanupTasks);
      }),
    );
  }
}
