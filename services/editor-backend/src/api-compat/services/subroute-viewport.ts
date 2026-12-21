import { BadRequestException, ConflictException } from '@nestjs/common';
import { field, parseJsonPositions } from '../../projects/navigation-json';
import { isPageLockActive } from '../../projects/page-lock';

export function firstSubroute<T extends { parentPageUid?: string | null; sortOrder: number }>(pages: T[], parentPageUid: string) {
  return pages.filter((page) => page.parentPageUid === parentPageUid).sort((a, b) => a.sortOrder - b.sortOrder)[0];
}

export function prepareSubrouteViewport(parent: {
  width?: number;
  height?: number;
  contentJson?: string;
  lockStatus?: number;
  lockTime?: string;
  lockUserId?: string;
  lockSessionId?: string;
  updateTime: string;
}, userId: string, lockSessionId: unknown) {
  const source = parent.contentJson?.trim() ? parent.contentJson : '{}';
  const content = readParentContent(source);
  const existing = findSubrouteViewport(content.componentList);
  if (existing?.attr && Number(existing.attr.w) > 0 && Number(existing.attr.h) > 0) {
    return { w: Math.round(Number(existing.attr.w)), h: Math.round(Number(existing.attr.h)) };
  }
  if (isPageLockActive(parent) &&
      (!lockSessionId || parent.lockUserId !== userId || parent.lockSessionId !== lockSessionId)) {
    throw new ConflictException({ code: 'PAGE_LOCK_CONFLICT', message: '父页面正在其他会话中编辑，请打开父页面后创建子路由' });
  }
  const w = Math.max(1, Math.round(Number(content.editCanvasConfig?.width || parent.width || 1920)));
  const h = Math.max(1, Math.round(Number(content.editCanvasConfig?.height || parent.height || 1080)));
  const component = {
    id: globalThis.crypto.randomUUID(),
    key: 'SubrouteViewport',
    chartConfig: { key: 'SubrouteViewport', chartKey: 'VSubrouteViewport', title: '子路由视口' },
    attr: { x: 0, y: 0, w, h, zIndex: content.componentList.length + 1, offsetX: 0, offsetY: 0 },
    layer: 0,
    option: {},
    status: { lock: false, hide: false, editorHide: false },
    styles: { opacity: 1, animations: [] },
  };
  // 只在组件列表末尾写入视口，保留父页其余配置的原始 JSON。
  const tree = parseJsonPositions(source);
  if (tree.kind !== 'object') throw new BadRequestException('父页面内容无法读取，请检查页面源码');
  const list = field(tree, 'componentList');
  const index = (list?.kind === 'array' ? list.end : tree.end) - 1;
  const value = list?.kind === 'array'
    ? (list.items.length ? ',' : '') + JSON.stringify(component)
    : (tree.fields.size ? ',' : '') + '"componentList":' + JSON.stringify([component]);
  parent.contentJson = source.slice(0, index) + value + source.slice(index);
  parent.updateTime = new Date().toISOString();
  return { w, h };
}

interface Component {
  key?: string;
  chartConfig?: { key?: string; [key: string]: unknown };
  attr?: { w?: number; h?: number; [key: string]: unknown };
  groupList?: Component[];
  childrenList?: Component[];
  [key: string]: unknown;
}

export function findSubrouteViewport(components?: Component[]): Component | undefined {
  for (const component of Array.isArray(components) ? components : []) {
    if ((component?.key || component?.chartConfig?.key) === 'SubrouteViewport') return component;
    const nested = findSubrouteViewport(component?.groupList) ?? findSubrouteViewport(component?.childrenList);
    if (nested) return nested;
  }
}

function readParentContent(source: string): {
  editCanvasConfig?: { width?: number; height?: number };
  componentList: Component[];
} {
  try {
    const content = JSON.parse(source);
    if (content && typeof content === 'object' && !Array.isArray(content)) {
      if (content.componentList === undefined) content.componentList = [];
      if (Array.isArray(content.componentList)) return content;
    }
  } catch {
    // 保留无法读取的原页面内容。
  }
  throw new BadRequestException('父页面内容无法读取，请检查页面源码');
}
