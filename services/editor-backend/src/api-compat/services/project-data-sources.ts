import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';
import type { ProjectDataSource } from '@w3d/screen-core';
import { isPageLockActive } from '../../projects/page-lock';

const changeSchema = z.object({
  source: z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(100),
    request: z.object({ requestDataType: z.literal(1), requestUrl: z.string().trim().min(1) }).passthrough() }),
  bindings: z.array(z.object({ pageUid: z.string().min(1), componentId: z.string().min(1) })).default([]),
});
type Page = { pageUid: string; pageName: string; contentJson?: string; lockTime?: string; lockStatus?: number; lockSessionId?: string; lockUserId?: string };
export async function prepareProjectSourceChange(input: unknown, config: Record<string, unknown>, pages: Page[],
  editor: { pageUid: string; sessionId?: string; userId: string }) {
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success) throw new BadRequestException('请填写项目接口名称和有效的 HTTP 请求配置');
  const { source, bindings } = parsed.data;
  const core = await import('@w3d/screen-core');
  const catalog: ProjectDataSource[] = [...core.projectDataSources(config).filter(item => item.id !== source.id), source];
  const changed = new Map<number, string>();
  const pending = new Set(bindings.map(item => JSON.stringify([item.pageUid, item.componentId])));
  const selectedPages = new Set(bindings.map(item => item.pageUid));
  for (const [index, page] of pages.entries()) {
    if (!selectedPages.has(page.pageUid) && !page.contentJson?.includes(source.id)) continue;
    const document = core.readDocument(page.contentJson || '{}');
    let affected = false;
    for (const location of core.locateComponents(document)) {
      const { component } = location;
      const request = core.record(component.request);
      if (pending.delete(JSON.stringify([page.pageUid, component.id]))) {
        if (Number(request.requestDataType) !== 1 && Number(request.requestDataType) !== 2)
          throw new BadRequestException('待提升组件的数据来源已改变');
        if (core.isLocked(location) || component.sharedComponent || location.ancestors.some(node => node.sharedComponent))
          throw new BadRequestException('请先解锁组件，公共组件请从属性面板绑定并保存');
        component.request = { requestDataType: 5, projectDataSourceId: source.id,
          ...(request.dataTransformConfig !== undefined ? { dataTransformConfig: request.dataTransformConfig } : {}),
          ...(request.staticDataset !== undefined ? { staticDataset: request.staticDataset } : {}),
          ...(request.inactiveDataModelConfig !== undefined ? { inactiveDataModelConfig: request.inactiveDataModelConfig } : {}) };
        affected = true;
      } else if (Number(request.requestDataType) === 5 && request.projectDataSourceId === source.id) affected = true;
    }
    if (!affected) continue;
    if (isPageLockActive(page) && !(page.pageUid === editor.pageUid && editor.sessionId && page.lockSessionId === editor.sessionId && page.lockUserId === editor.userId))
      throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '「' + page.pageName + '」正在其他会话中编辑' });
    core.syncProjectDataSources(document, catalog);
    changed.set(index, JSON.stringify(document));
  }
  if (pending.size) throw new BadRequestException('待绑定的组件已不存在');
  return { catalog, changed };
}
