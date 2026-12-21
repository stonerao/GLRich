import { BadRequestException } from '@nestjs/common';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function visitComponents(contentJson: string, visit: (item: Record<string, unknown>) => void) {
  let document: Record<string, unknown>;
  try {
    document = record(JSON.parse(contentJson));
  } catch {
    return;
  }
  function walk(items: unknown) {
    if (!Array.isArray(items)) return;
    for (const value of items) {
      const item = record(value);
      visit(item);
      walk(item.groupList);
      walk(item.childrenList);
    }
  }
  walk(document.componentList);
  walk(document.components);
  return document;
}

function isRetiredMap(item: Record<string, unknown>) {
  return (item.key || record(item.chartConfig).key) === 'MapGIS2D';
}

export function assertNoRetiredComponents(
  pages: Array<{ pageName?: string; pageUid?: string; contentJson?: string | null }>,
) {
  const affected: string[] = [];
  for (const page of pages) {
    visitComponents(page.contentJson || '', (item) => {
      const title = record(item.chartConfig).title || item.id;
      const retired = isRetiredMap(item) ||
        ((item.key || record(item.chartConfig).key) === 'SceneLegend' && record(item.option).targetKind === 'map');
      if (retired) affected.push(`${page.pageName || page.pageUid || '页面'} / ${title || 'GIS 组件'}`);
    });
  }
  if (affected.length) {
    const summary = affected.length > 10
      ? `${affected.slice(0, 10).join('、')}等 ${affected.length} 处`
      : affected.join('、');
    throw new BadRequestException(`二维 GIS 已下线，请移除或替换以下组件后重试：${summary}`);
  }
}

export function withoutRetiredMapConfiguration(contentJson: string): string {
  let changed = false;
  const document = visitComponents(contentJson, (item) => {
    if (!isRetiredMap(item)) return;
    const { key, title } = record(item.chartConfig);
    item.chartConfig = { key, title };
    item.option = {};
    delete item.request;
    delete item.filter;
    delete item.events;
    changed = true;
  });
  return changed ? JSON.stringify(document) : contentJson;
}
