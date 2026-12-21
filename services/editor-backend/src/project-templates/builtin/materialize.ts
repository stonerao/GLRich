import { createHash } from 'node:crypto';
import { collectTemplateComponentIds, remapTemplateReferences } from '../clone';
import type { BuiltinCatalog, BuiltinTemplate } from './types';

export function stableId(key: string): string {
  const hex = createHash('sha256').update(key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function materializeBuiltinTemplate(
  catalog: BuiltinCatalog,
  item: BuiltinTemplate,
) {
  if (item.pages) return { ...item, pages: item.pages };
  const shared = catalog.pageSets?.[item.pageSet || ''];
  if (!shared) throw new Error(`默认模板缺少页面集合：${item.key}`);
  const ids = new Map<string, string>();
  collectTemplateComponentIds(shared, ids);
  for (const id of ids.keys())
    ids.set(id, stableId(`template-component:${item.key}:${id}`));
  const entry = shared.find((page) => page.pageUid === item.entryPageUid);
  if (!entry) throw new Error(`默认模板缺少入口页面：${item.key}`);
  const ordered = [entry, ...shared.filter((page) => page !== entry)];
  return {
    ...item,
    pages: remapTemplateReferences(ordered, ids) as typeof shared,
  };
}
