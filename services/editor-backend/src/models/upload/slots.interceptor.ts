import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  ServiceUnavailableException,
} from '@nestjs/common';
import { finalize } from 'rxjs';
import { getModelUploadLimits } from './limits';

let activeModelUploads = 0;

export class UploadSlotsBusyException extends ServiceUnavailableException {
  constructor() {
    super('文件上传繁忙，请稍后重试');
  }
}

@Injectable()
export class ModelUploadSlotsInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    if (activeModelUploads >= getModelUploadLimits().maxConcurrentUploads)
      throw new UploadSlotsBusyException();
    activeModelUploads++;
    return next.handle().pipe(
      finalize(() => {
        activeModelUploads--;
      }),
    );
  }
}
