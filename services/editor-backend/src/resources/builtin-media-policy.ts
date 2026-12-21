import { ForbiddenException } from '@nestjs/common';

export function assertPublicMediaWritable(scope: string, resourceType: string) {
  if (scope === 'public' && ['image', 'video'].includes(resourceType.toLowerCase())) {
    throw new ForbiddenException('公共媒体由平台内置，仅可浏览和使用');
  }
}
