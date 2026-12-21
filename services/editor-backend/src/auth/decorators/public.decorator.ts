import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * @Public() 装饰器
 * 标记路由为公开访问，跳过 JwtAuthGuard 认证
 *
 * 用法：
 *   @Public()
 *   @Get('status')
 *   async getStatus() { ... }
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
