import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AIController } from './ai.controller';
import { PermissionGuard } from '../common/guards/permission.guard';
import { REQUIRE_PERMISSIONS_KEY } from '../common/decorators/require-permission.decorator';

/**
 * AI 管理写入端点的权限回归测试。
 *
 * 为什么值得单测：这几个端点是**平台级写入能力** —— 改掉 provider / baseUrl /
 * apiKey 就等于改掉全平台的 AI 出口与凭据。而它们曾经只有 `JwtAuthGuard`，
 * 意味着**任何已登录用户（含只读角色）都能改**：可以把平台 AI 指向自己的端点、
 * 换成自己的 key，还能白嫖 `/test` 与 `/generate-item` 的额度。
 *
 * 这类缺口不会在功能测试里暴露（功能都"正常"），只能靠对元数据的断言守住。
 * 因此这里断言的是"守卫与权限码确实挂在方法上"，而不是它的运行时效果 ——
 * 后者由 PermissionGuard 自己的测试覆盖。
 */

/** 记为方法名 → 期望权限码。 */
const PROTECTED_METHODS: Array<{ method: string; permission: string }> = [
  { method: 'getManagementConfig', permission: 'platform:manage' },
  { method: 'updateManagementConfig', permission: 'platform:manage' },
  { method: 'verifyManagementConnection', permission: 'platform:manage' },
  { method: 'testManagementPrompt', permission: 'platform:manage' },
  { method: 'generateManagementItem', permission: 'platform:manage' },
];

function handlerOf(method: string): object {
  const handler = Object.getOwnPropertyDescriptor(
    AIController.prototype,
    method,
  )?.value;
  if (typeof handler !== 'function') {
    throw new Error(`AIController 上找不到方法 ${method}`);
  }
  return handler;
}

describe('AI 管理端点：平台级写入必须带 RBAC', () => {
  it.each(PROTECTED_METHODS)(
    '$method 必须声明 platform:manage',
    ({ method, permission }) => {
      const permissions = Reflect.getMetadata(
        REQUIRE_PERMISSIONS_KEY,
        handlerOf(method),
      );
      expect(permissions).toBeDefined();
      expect(permissions).toContain(permission);
    },
  );

  it.each(PROTECTED_METHODS)(
    '$method 必须挂 PermissionGuard',
    ({ method }) => {
      const guards = Reflect.getMetadata(GUARDS_METADATA, handlerOf(method));
      expect(guards).toBeDefined();
      expect(guards).toContain(PermissionGuard);
    },
  );

  it('新增的 verify-connection 端点也在保护范围内', () => {
    // 显式再断言一次：新增端点最容易漏挂守卫
    const methods = PROTECTED_METHODS.map((entry) => entry.method);
    expect(methods).toContain('verifyManagementConnection');
  });
});
