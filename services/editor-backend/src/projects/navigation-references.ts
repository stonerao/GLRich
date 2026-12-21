import { ConflictException } from '@nestjs/common';
import type { SharedComponentDefinition, ScreenDocument } from '@w3d/screen-core';
import {
  applyTextEdits,
  field,
  items,
  parseJsonPositions,
  string,
  type JsonNode,
  type TextEdit,
} from './navigation-json';
import {
  rewriteEventNavigationReferences,
  type ProjectCopyReference,
} from './navigation-event-references';

export type PageCopyReference = {
  sourceId: string;
  sourceUid: string;
  targetId: string;
  targetUid: string;
  sourceName?: string;
  sourceIsControl?: boolean;
};

export function rewritePageNavigationReferences(
  content: string,
  pages: readonly PageCopyReference[],
  folders: ReadonlyMap<string, string> = new Map(),
  project?: ProjectCopyReference,
  onPageReference?: (sourceUid: string) => void,
  preserveSharedNavigation = false,
): string {
  if (!content.trim() || (!pages.length && !folders.size && !project))
    return content;
  const componentKeys = ['PageNav', 'InputsNavigation'];
  if (
    !componentKeys.some((key) => content.includes(key)) &&
    !content.includes('jumpToInternalPage') &&
    !content.includes('remoteControl') &&
    !content.includes('subroutePageUid') &&
    !content.includes('subrouteMenu') &&
    !content.includes('activePageStyle') &&
    !content.includes('setSubroute') &&
    !(project && content.includes('editCanvasConfig')) &&
    !content.includes('\\u')
  )
    return content;
  try {
    JSON.parse(content);
  } catch {
    return content;
  }
  let document: JsonNode;
  try {
    // 定位原文并仅替换目标字符串，避免整页重序列化损失大整数或改动其他配置。
    document = parseJsonPositions(content);
  } catch {
    throw new ConflictException('页面导航配置无法安全解析，无法复制');
  }
  const references = new Map<string, PageCopyReference | null>();
  const names = new Map<string, PageCopyReference | null>();
  for (const page of pages) {
    for (const key of [page.sourceId, page.sourceUid]) {
      if (!key) continue;
      const previous = references.get(key);
      references.set(key, previous === undefined || previous === page ? page : null);
    }
    if (page.sourceName && !page.sourceIsControl) {
      const previous = names.get(page.sourceName);
      names.set(
        page.sourceName,
        previous === undefined || previous === page ? page : null,
      );
    }
  }
  const edits: TextEdit[] = [];
  const canvasProject = field(field(document, 'editCanvasConfig'), 'projectId');
  if (project && canvasProject?.kind === 'string' && canvasProject.value !== project.targetId) {
    edits.push({ start: canvasProject.start, end: canvasProject.end, value: project.targetId });
  }
  const resolvePage = (value: string, kind: 'selection' | 'target'): string => {
    if (!references.has(value)) return value;
    const page = references.get(value);
    if (!page) throw new ConflictException('页面导航引用对应多个页面，无法安全复制');
    onPageReference?.(page.sourceUid);
    return kind === 'selection' && value === page.sourceId ? page.targetId : page.targetUid;
  };
  const resolvePageName = (value: string, required: boolean): string => {
    if (references.has(value) || !names.has(value))
      return resolvePage(value, 'target');
    const page = names.get(value);
    if (!page) {
      if (required)
        throw new ConflictException('远程控制的页面名称不唯一，无法安全复制');
      return value;
    }
    onPageReference?.(page.sourceUid);
    return page.targetUid;
  };
  const replacePage = (node: JsonNode | undefined, kind: 'selection' | 'target') => {
    if (node?.kind !== 'string') return;
    const value = resolvePage(node.value, kind);
    if (value !== node.value) edits.push({ start: node.start, end: node.end, value });
  };
  const replaceButtonUrl = (node: JsonNode | undefined) => {
    if (node?.kind !== 'string') return;
    if (!node.value.startsWith('?') || references.has(node.value)) {
      replacePage(node, 'target');
      return;
    }
    const hashIndex = node.value.indexOf('#');
    const query = node.value.slice(1, hashIndex < 0 ? undefined : hashIndex);
    const params = new URLSearchParams(query);
    const name = ['pageUid', 'pageId', 'page'].find((key) => params.get(key));
    if (!name) return;
    const previous = params.get(name)!;
    const next = resolvePage(previous, 'target');
    if (previous === next) return;
    const parts = query.split('&');
    const index = parts.findIndex((part) => new URLSearchParams(part).has(name));
    const separator = parts[index].indexOf('=');
    parts[index] = parts[index].slice(0, separator + 1) + encodeURIComponent(next);
    const value = '?' + parts.join('&') + (hashIndex < 0 ? '' : node.value.slice(hashIndex));
    edits.push({ start: node.start, end: node.end, value });
  };
  const visit = (component: JsonNode) => {
    if (preserveSharedNavigation && field(component, 'sharedComponent')) return;
    const key = string(field(component, 'key')) || string(field(field(component, 'chartConfig'), 'key'));
    const option = field(component, 'option');
    if (key === 'TextCommon' || key === 'InputsButton') {
      items(field(field(option, 'activePageStyle'), 'pageUids')).forEach(node => replacePage(node, 'selection'));
    }
    if (key === 'InputsButton') {
      replacePage(field(option, 'subroutePageUid'), 'target');
      items(field(option, 'subrouteMenu')).forEach(item => replacePage(field(item, 'pageUid'), 'target'));
    }
    if (key === 'W3DEditor') {
      items(field(option, 'subroutePageUids')).forEach(node => replacePage(node, 'target'));
    }
    if (key === 'PageNav') {
      items(field(option, 'selectedPageIds')).forEach((node) => replacePage(node, 'selection'));
      for (const node of items(field(option, 'selectedFolderIds'))) {
        if (node.kind !== 'string') continue;
        const value = folders.get(node.value);
        if (value && value !== node.value) edits.push({ start: node.start, end: node.end, value });
      }
    }
    if (key === 'InputsNavigation') {
      for (const mapping of items(field(option, 'buttonMappings'))) {
        replaceButtonUrl(field(mapping, 'url'));
      }
    }
    try {
      edits.push(
        ...rewriteEventNavigationReferences(
          field(component, 'events'),
          (value) => resolvePage(value, 'target'),
          project ? { ...project, resolvePageName } : undefined,
        ),
      );
    } catch (error) {
      if (error instanceof ConflictException) {
        const name =
          string(field(field(component, 'chartConfig'), 'title')) ||
          key ||
          '未命名组件';
        const id = string(field(component, 'id'));
        throw new ConflictException(
          `组件「${name}」${id ? `（${id}）` : ''}：${error.message}`,
        );
      }
      throw error;
    }
    for (const name of ['groupList', 'childrenList']) items(field(component, name)).forEach(visit);
  };
  for (const name of ['componentList', 'components']) items(field(document, name)).forEach(visit);
  return applyTextEdits(content, edits);
}

export function rewriteSharedComponentNavigation(definitions: unknown, pages: readonly PageCopyReference[], folders?: ReadonlyMap<string, string>, project?: ProjectCopyReference) {
  if (!Array.isArray(definitions)) return undefined;
  return (definitions as SharedComponentDefinition[]).map(definition => {
    const document = JSON.stringify({ componentList: [definition.root] });
    const rewritten = JSON.parse(rewritePageNavigationReferences(document, pages, folders, project)) as ScreenDocument;
    return { ...definition, root: rewritten.componentList[0] };
  });
}
