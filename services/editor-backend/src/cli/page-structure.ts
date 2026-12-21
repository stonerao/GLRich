import { randomUUID } from 'node:crypto';
import type { Rect, ScreenComponent, ScreenDocument } from '@w3d/screen-core/author-layers';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
export type LayerCanvas = { width?: number; height?: number };
export type LayerTools = typeof import('@w3d/screen-core/author-layers');
export type LayerStep = { ids: string[] } & (
  | { operation: 'page.component.remove' }
  | { operation: 'page.component.reorder'; order: 'front' | 'back' | 'forward' | 'backward' }
  | { operation: 'page.component.group'; groupId: string; container: boolean; name?: string; ref?: string }
  | { operation: 'page.component.ungroup' }
  | { operation: 'page.component.reparent'; parentId: string | null }
  | { operation: 'page.component.place'; anchorId: string; position: 'before' | 'after' }
  | LayerGeometryStep
);
export type LayerCopyStep = { operation: 'page.component.copy'; ids: string[]; ref?: string; offset?: { x: number; y: number }; targetLayer?: number };
type LayerGeometryStep = { resolution: string | null } & (
  | { operation: 'page.component.set-rect'; rect: Partial<Rect> }
  | { operation: 'page.component.move'; dx: number; dy: number }
  | { operation: 'page.component.align'; alignment: Parameters<LayerTools['alignComponents']>[2]; to: 'selection' | 'canvas' }
  | { operation: 'page.component.distribute'; axis: 'x' | 'y' }
);
type Position = { parentId: string | null; collection: 'componentList' | 'groupList' | 'childrenList'; index: number; bounds: Rect };
type PreparedCopy = {
  roots: ScreenComponent[];
  mappings: { sourceId: string; id: string }[];
  profiles: { index: number; overrides: DataRecord }[];
};
export type LayerStructureChange = {
  kind: 'structure'; id: string; previousHash: string; nextHash: string;
  differences: { id: string; previous: Position | null; next: Position | null }[];
} & ({ step: LayerStep; copy?: never } | { step: LayerCopyStep; copy: PreparedCopy });

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function layoutDocument(document: DataRecord, canvas: LayerCanvas): ScreenDocument {
  return {
    ...document,
    editCanvasConfig: { width: canvas.width ?? 1920, height: canvas.height ?? 1080, ...record(document.editCanvasConfig) },
    requestGlobalConfig: record(document.requestGlobalConfig),
    componentList: document.componentList as ScreenComponent[],
  };
}

function findResolution(profiles: ReturnType<LayerTools['activeResolutionProfiles']>, key: string | null) {
  if (key === null) return;
  const profile = profiles.find(item => item.key === key);
  if (!profile) throw cliError(404, 'RESOLUTION_NOT_FOUND', '当前页面没有启用该分辨率档案', { resolution: key });
  return profile;
}

export function inspectPageLayout(document: DataRecord, canvas: LayerCanvas, tools: LayerTools, resolution: string | null) {
  const screen = layoutDocument(document, canvas);
  const profiles = tools.activeResolutionProfiles(screen);
  const profile = findResolution(profiles, resolution);
  const view = profile ? tools.previewDocument(screen, profile) : document;
  const { width, height } = profile ?? screen.editCanvasConfig;
  return { view, profile, resolutions: profiles.map(({ key, name, width, height }) => ({ key, name, width, height })), canvas: { resolution, width, height } };
}

function positions(document: ScreenDocument) {
  const layers = new Map<string, Position>();
  const visit = (children: ScreenComponent[], parentId: string | null, collection: Position['collection']) => {
    for (const [index, component] of children.entries()) {
      const { x, y, w, h } = component.attr ?? {};
      if (![x, y, w, h].every(Number.isFinite)) {
        throw cliError(409, 'PAGE_DOCUMENT_INVALID', '图层位置或尺寸无效', { componentId: component.id });
      }
      layers.set(component.id, { parentId, collection, index, bounds: { x, y, w, h } });
      for (const collection of ['groupList', 'childrenList'] as const) {
        const list = component[collection];
        if (list == null) continue;
        if (!Array.isArray(list)) throw cliError(409, 'PAGE_DOCUMENT_INVALID', '图层子级结构无效', { componentId: component.id });
        visit(list, component.id, collection);
      }
    }
  };
  visit(document.componentList, null, 'componentList');
  return layers;
}

function editGeometry(screen: ScreenDocument, step: LayerGeometryStep & { ids: string[] }, tools: LayerTools, profile?: ReturnType<typeof findResolution>) {
  tools.editResolutionGeometry(screen, profile, view => tools.withNavigationGeometry(view, undefined, () => {
    const { ids } = step;
    switch (step.operation) {
      case 'page.component.set-rect': {
        const { attr } = tools.findComponentById(view, ids[0])!;
        const { x, y, w, h } = attr;
        tools.setComponentRects(view, { [ids[0]]: { x, y, w, h, ...step.rect } });
        break;
      }
      case 'page.component.move': tools.moveComponents(view, ids, step.dx, step.dy); break;
      case 'page.component.align': tools.alignComponents(view, ids, step.alignment, step.to === 'canvas'); break;
      case 'page.component.distribute': tools.distributeComponents(view, ids, step.axis); break;
    }
  }));
}

function copyLayers(screen: ScreenDocument, step: LayerCopyStep, tools: LayerTools): PreparedCopy {
  const original = tools.copyWithNavigationGeometry(screen, step.ids);
  const mappings = [...tools.walkComponents(original.components)].map(component => ({ sourceId: component.id, id: randomUUID() }));
  const ids = new Map<string, string>(mappings.map(({ sourceId, id }) => [sourceId, id]));
  const profiles = screen.editCanvasConfig.responsiveProfiles;
  const entries = Array.isArray(profiles) ? profiles.map(record) : [];
  const rootIds = tools.applySharedStructure(screen, (view, profileKey) => {
    const clipboard = profileKey === undefined ? original : tools.copyWithNavigationGeometry(view, step.ids);
    const source = tools.walkComponents(clipboard.components);
    const pasted = tools.withNavigationGeometry(view, undefined, () => tools.pasteComponents(view, clipboard,
      () => ids.get(source.next().value!.id)!, { ...step.offset, targetLayer: step.targetLayer, numberTitles: true }));
    if (profileKey === undefined) for (const entry of entries) {
      const overrides = record(entry.componentOverrides);
      const inherited = mappings.flatMap(({ sourceId, id }) => Object.hasOwn(overrides, sourceId) ? [[id, structuredClone(overrides[sourceId])]] : []);
      if (inherited.length) entry.componentOverrides = { ...overrides, ...Object.fromEntries(inherited) };
    }
    return pasted;
  });
  const rootSet = new Set(rootIds), cloneIds = new Set(ids.values());
  return {
    roots: screen.componentList.filter(component => rootSet.has(component.id)), mappings,
    profiles: entries.flatMap((entry, index) => {
      const overrides = Object.fromEntries(Object.entries(record(entry.componentOverrides)).filter(([id]) => cloneIds.has(id)));
      return Object.keys(overrides).length ? [{ index, overrides }] : [];
    }),
  };
}

function replayCopy(document: DataRecord, copy: PreparedCopy) {
  // 旧事件迁移会生成蓝图节点和时间戳，提交直接采用预检生成的副本。
  (document.componentList as ScreenComponent[]).push(...structuredClone(copy.roots));
  const profiles = record(document.editCanvasConfig).responsiveProfiles as DataRecord[];
  for (const { index, overrides } of copy.profiles) {
    profiles[index].componentOverrides = { ...record(profiles[index].componentOverrides), ...structuredClone(overrides) };
  }
}

function structure(document: DataRecord, step: LayerStep | LayerCopyStep, tools: LayerTools, canvas: LayerCanvas) {
  const screen = layoutDocument(document, canvas);
  const profiles = screen.editCanvasConfig.responsiveProfiles;
  const profile = 'resolution' in step && step.resolution !== null
    ? findResolution(tools.activeResolutionProfiles(screen), step.resolution)
    : undefined;
  let copy: PreparedCopy | undefined;
  try {
    if (step.operation === 'page.component.copy') copy = copyLayers(screen, step, tools);
    else if ('resolution' in step) editGeometry(screen, step, tools, profile);
    else tools.applySharedStructure(screen, view => {
      if (step.operation === 'page.component.remove') {
        tools.removeComponentTrees(view, step.ids);
        return;
      }
      if (step.operation === 'page.component.reorder') {
        tools.reorderComponents(view, step.ids, step.order);
        return;
      }
      tools.withNavigationGeometry(view, undefined, () => {
        if (step.operation === 'page.component.group') {
          tools.groupComponents(view, step.ids, step.groupId, step.container);
          if (step.name) tools.findComponentById(view, step.groupId)!.chartConfig!.title = step.name;
        } else if (step.operation === 'page.component.ungroup') {
          tools.ungroupComponents(view, step.ids);
        } else if (step.operation === 'page.component.reparent') {
          tools.reparentComponents(view, step.ids, step.parentId);
        } else {
          tools.placeComponents(view, step.ids, step.anchorId, step.position);
        }
      });
    });
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw cliError(409, 'resolution' in step ? 'LAYER_GEOMETRY_INVALID' : 'LAYER_STRUCTURE_INVALID', error instanceof TypeError ? '图层文档缺少布局所需字段' : error.message);
  }
  document.componentList = screen.componentList;
  if (screen.editCanvasConfig.responsiveProfiles !== profiles) {
    document.editCanvasConfig = { ...record(document.editCanvasConfig), responsiveProfiles: screen.editCanvasConfig.responsiveProfiles };
  }
  return copy;
}

function stepPositions(document: DataRecord, step: LayerStep | LayerCopyStep, tools: LayerTools, canvas: LayerCanvas) {
  const screen = layoutDocument(document, canvas);
  const profile = 'resolution' in step && step.resolution !== null
    ? findResolution(tools.activeResolutionProfiles(screen), step.resolution)
    : undefined;
  return positions(profile ? tools.previewDocument(screen, profile) : screen);
}

export function planLayerStructure(document: DataRecord, step: LayerStep | LayerCopyStep, tools: LayerTools, canvas: LayerCanvas): LayerStructureChange | undefined {
  const previous = stepPositions(document, step, tools, canvas);
  const previousHash = projectRequestHash([document, canvas]);
  const copy = structure(document, step, tools, canvas);
  const next = stepPositions(document, step, tools, canvas);
  const nextHash = projectRequestHash([document, canvas]);
  if (previousHash === nextHash) return;
  const differences = [...new Set([...previous.keys(), ...next.keys()])].flatMap(id => {
    const before = previous.get(id) ?? null, after = next.get(id) ?? null;
    return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ id, previous: before, next: after }];
  });
  const change = { kind: 'structure' as const, previousHash, nextHash, differences };
  if (step.operation === 'page.component.copy') {
    return { ...change, id: copy!.mappings.find(item => item.sourceId === step.ids[0])!.id, step, copy: copy! };
  }
  return { ...change, id: step.operation === 'page.component.group' ? step.groupId : step.ids[0], step };
}

export function applyLayerStructure(document: DataRecord, change: LayerStructureChange, tools: LayerTools, canvas: LayerCanvas) {
  if (projectRequestHash([document, canvas]) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '图层结构或布局已变化，请重新预检');
  }
  if (change.copy) replayCopy(document, change.copy);
  else structure(document, change.step, tools, canvas);
  if (projectRequestHash([document, canvas]) !== change.nextHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '图层布局与预检不一致，请重新预检');
  }
}
