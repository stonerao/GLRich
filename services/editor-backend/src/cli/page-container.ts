import type { CliPageContainerLayoutOperation } from '@w3d/contracts/schemas';
import type { Rect, ScreenComponent, ScreenDocument } from '@w3d/screen-core/author-layers';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { LayerTools } from './page-structure';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Layer = { id: string; type: string; component: DataRecord; locked: boolean };
type LayoutPatch = CliPageContainerLayoutOperation['patch'];
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const customBodies = new Set(['TabsContainer', 'OverlayContainer']);

function supportsLayout(layer: Layer) {
  return Array.isArray(layer.component.childrenList);
}

function readSettings(config: DataRecord) {
  const { layout, padding, overflow, flexItemAutoWidth } = config;
  const engine = config.layoutEngine === 'css' ? 'css' : 'legacy';
  const { direction, gap: flexGap, justifyContent, alignItems, wrap } = record(config.flexConfig);
  const { columns, rows, gap: gridGap } = record(config.gridConfig);
  return {
    layout: layout === 'flex' || layout === 'grid' || layout === 'flow' && engine === 'css' ? layout : 'free',
    layoutEngine: engine,
    padding: typeof padding === 'number' ? padding : 0,
    overflow: overflow === 'auto' || overflow === 'visible' || overflow === 'scroll' ? overflow : 'hidden',
    flexItemAutoWidth: flexItemAutoWidth === true,
    flexConfig: { direction, gap: flexGap, justifyContent, alignItems, ...(engine === 'css' ? { wrap: wrap === true } : {}) },
    gridConfig: { columns, rows, gap: gridGap },
  };
}

export function containerLayoutSummary(layer: Layer) {
  return supportsLayout(layer) ? { ...readSettings(record(layer.component.containerConfig)), editable: !layer.locked } : undefined;
}

function mergeSettings(config: DataRecord, patch: LayoutPatch) {
  const { flexConfig, gridConfig, ...fields } = patch;
  return {
    ...config, ...fields,
    ...(fields.layout === 'flow' ? { layoutEngine: 'css' } : fields.layout === 'grid' ? { layoutEngine: 'legacy' } : {}),
    ...(flexConfig ? { flexConfig: { ...record(config.flexConfig), ...flexConfig } } : {}),
    ...(gridConfig ? { gridConfig: { ...record(config.gridConfig), ...gridConfig } } : {}),
  };
}

function changesLegacyFlex(current: DataRecord, next: DataRecord) {
  return current.layout === 'flex' && current.layoutEngine !== 'css' && next.layout === 'flex' && next.layoutEngine === 'css';
}

function layoutHash(component: DataRecord, migrate: boolean) {
  const config = record(component.containerConfig);
  if (!migrate) return projectRequestHash(config);
  const children = component.childrenList as ScreenComponent[];
  return projectRequestHash({ config, children: children.map(child => [child.id, child.layoutItem ?? null]) });
}

function applyLayoutPatch(layer: Layer, current: DataRecord, patch: LayoutPatch, tools: LayerTools) {
  const next = mergeSettings(current, patch);
  if (changesLegacyFlex(current, next)) tools.applyContainerLayout(layer.component as ScreenComponent, 'flex');
  layer.component.containerConfig = mergeSettings(record(layer.component.containerConfig), patch);
}

export type PageContainerLayoutChange = {
  kind: 'page-container-layout'; id: string; type: string; patch: LayoutPatch; previousHash: string;
  previous: ReturnType<typeof readSettings>; next: ReturnType<typeof readSettings>;
};

export function planContainerLayoutChange(layer: Layer, patch: LayoutPatch, tools: LayerTools): PageContainerLayoutChange | undefined {
  if (!supportsLayout(layer)) {
    throw cliError(422, 'CONTAINER_LAYOUT_UNAVAILABLE', '该图层没有普通容器布局设置', { componentId: layer.id });
  }
  const current = record(layer.component.containerConfig);
  const next = mergeSettings(current, patch);
  if (isDeepStrictEqual(current, next)) return;
  const previousHash = layoutHash(layer.component, changesLegacyFlex(current, next));
  applyLayoutPatch(layer, current, patch, tools);
  return {
    kind: 'page-container-layout', id: layer.id, type: layer.type, patch, previousHash,
    previous: readSettings(current), next: readSettings(record(layer.component.containerConfig)),
  };
}

export function applyContainerLayoutChange(layer: Layer | undefined, change: PageContainerLayoutChange, tools: LayerTools) {
  if (!layer || layer.locked || layer.type !== change.type || !supportsLayout(layer)) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '目标容器已变化，请重新预检');
  }
  const current = record(layer.component.containerConfig);
  if (layoutHash(layer.component, changesLegacyFlex(current, mergeSettings(current, change.patch))) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '容器布局已变化，请重新预检');
  }
  applyLayoutPatch(layer, current, change.patch, tools);
}

export function inspectAutoLayoutBounds(screen: ScreenDocument, tools: LayerTools) {
  const bounds = new Map<string, Rect>();
  for (const location of tools.locateComponents(screen)) {
    if (!tools.isAutoLayoutChild(location) || location.runtimeBounds || record(location.component.status).hide ||
        location.ancestors.some(parent => record(parent.status).hide || customBodies.has(String(parent.chartConfig?.key || parent.key)))) continue;
    bounds.set(location.component.id, location.world);
  }
  return bounds;
}
