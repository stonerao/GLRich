import type { CliComponentResponsiveOperation, CliPageAppearanceOperation, CliPageBlockOperation, CliPageCanvasOperation, CliPageChartQueryOperation, CliPageComparisonOperation, CliPageContainerLayoutOperation, CliPageDisplayOperation, CliPageDraftOperation, CliPageEventOperation, CliPageMediaOperation, CliPageMediaStreamOperation, CliPageResolutionOperation, CliPageStaticDataOperation, CliPageStructureOperation, CliPageTableAnalysisOperation, CliPageTableQueryOperation, CliPageVariableOperation } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import type { DataModel } from '../data-model/entities/model';
import type { DataAccessAnalysisService } from '../data-access/analysis/service';
import { assertAddable, canEditStaticText } from './component-defaults';
import { controlValueBinding } from './control-value-binding';
import type { LayerFields, LayerSnapshot, PageChange } from './entities';
import { cliError } from './protocol';
import { applyDataBinding, dataBindingChannels, dataBindingSummary, metricBindingIssue, prepareDataBinding, type DataBindingChange } from './data-binding';
import { applySceneChange, createSceneAliases, createScenePlanner, sceneComponents, sceneRemovals, type ModelBindings, type SceneAliases } from './scene-document';
import { assertSceneRemovalReferences, type SceneRemovalReference, type SceneRemovalTarget } from './scene-references';
import type { SceneBackgroundBindings } from './scene-settings';
import type { DataAccessBindings } from './data-access';
import { isLibraryInsert, materializeLibraryComponent, type LibraryBindings } from './library';
import { applyLayerStructure, planLayerStructure, type LayerCanvas, type LayerCopyStep, type LayerStep, type LayerTools } from './page-structure';
import { applyPageVariableChange, pageVariableBindings, planPageVariableChange, resolvePageVariable } from './page-variables';
import { applyPageEventChange, assertChoiceEventValueType, planPageEventChange } from './page-events';
import { eventValueFields, pageEventTargetActions } from './page-events/steps';
import { applyPageBlockChange, planPageBlockChange } from './page-blocks';
import { applyPageMediaChange, pageLayerMedia, planPageMediaChange, type PageMediaBindings } from './page-media';
import { applyPageStreamChange, pageStreamSummary, planPageStreamChange } from './page-stream';
import { applyPageDataAccess, planPageDataAccess, readPageDataAccess, type PageDataAccessChange } from './page-data-access';
import { applyPageDataUnbind, planPageDataUnbind, type PageDataUnbindChange } from './page-data-unbind';
import { applyPageDisplay, planPageDisplay, readPageDisplay } from './page-display';
import { applyPageComparison, comparisonSourceIssue, comparisonSummary, isPeriodComparison, planPageComparison, supportsComparison } from './page-comparison';
import { applyTableAnalysis, planTableAnalysis, requiresTableAnalysisRows, tableAnalysisBindingIssue, tableAnalysisSummary } from './page-table-analysis';
import { biPageQuerySummary } from './page-bi-source';
import { applyChartQuery, chartQueryKind, chartQuerySummary, planChartQuery } from './page-chart-query';
import { applyTableQuery, planTableQuery } from './page-table-query';
import { applyPageStaticData, planPageStaticData, readPageStaticData } from './page-static-data';
import { applyPageCanvasChange, normalizePageDisplayLayer, planPageCanvasChange } from './page-canvas';
import { applyPageResolutionChange, planPageResolutionChange, resolveResolutionKey } from './page-resolutions';
import { applyPageResponsiveChange, componentResponsiveConstraints, planPageResponsiveChange } from './page-responsive';
import { applyPageAppearanceChange, componentAppearanceSummary, planPageAppearanceChange } from './page-appearance';
import { applyContainerLayoutChange, planContainerLayoutChange } from './page-container';
import { assertPageLayerRemovalReferences } from './page-layer-references';

type DataRecord = Record<string, unknown>;
type Layer = {
  id: string; type: string; parents: string[]; locked: boolean; ownLocked: boolean; component: DataRecord;
  index: number; collection: 'componentList' | 'groupList' | 'childrenList';
};
type Update = Extract<PageChange, { kind: 'update' }>;
type Addition = Extract<PageChange, { kind: 'add' }>;
type PageLockOperation = Extract<CliPageDraftOperation, { op: 'page.component.set-locked' }>;
type OrdinaryOperation = Exclude<CliPageDraftOperation, CliPageStructureOperation | CliPageVariableOperation | CliPageEventOperation | CliPageBlockOperation | CliPageMediaOperation | CliPageMediaStreamOperation | CliPageDisplayOperation | CliPageComparisonOperation | CliPageTableAnalysisOperation | CliPageTableQueryOperation | CliPageChartQueryOperation | CliPageStaticDataOperation | CliPageCanvasOperation | CliPageResolutionOperation | CliComponentResponsiveOperation | CliPageContainerLayoutOperation | CliPageAppearanceOperation | PageLockOperation>;
type LayerTarget = Extract<CliPageStructureOperation, { op: 'page.component.set-rect' }>['target'];
const isStructure = (operation: CliPageDraftOperation): operation is CliPageStructureOperation =>
  'targets' in operation || operation.op === 'page.component.set-rect';
const isPageVariable = (operation: CliPageDraftOperation): operation is CliPageVariableOperation => operation.op.startsWith('page.variable.');
const isPageEvent = (operation: CliPageDraftOperation): operation is CliPageEventOperation => operation.op.startsWith('page.event.');
const isPageBlock = (operation: CliPageDraftOperation): operation is CliPageBlockOperation => operation.op === 'page.block.update';
const isPageMedia = (operation: CliPageDraftOperation): operation is CliPageMediaOperation => operation.op === 'page.media.bind';
const isPageDisplay = (operation: CliPageDraftOperation): operation is CliPageDisplayOperation => operation.op === 'page.component.configure-display';
const isResolution = (operation: CliPageDraftOperation): operation is CliPageResolutionOperation => operation.op.startsWith('page.resolution.');
const isResponsive = (operation: CliPageDraftOperation): operation is CliComponentResponsiveOperation =>
  operation.op === 'page.component.configure-responsive' || operation.op === 'page.component.set-resolution-override';
const isOrdinary = (operation: CliPageDraftOperation): operation is OrdinaryOperation =>
  operation.op !== 'page.component.set-locked' && operation.op !== 'page.canvas.update' && operation.op !== 'page.container.configure-layout' &&
  operation.op !== 'page.component.configure-appearance' && operation.op !== 'page.media.set-stream' && !isStructure(operation) && !isPageVariable(operation) &&
  operation.op !== 'page.component.set-static-data' && !isPageEvent(operation) && !isPageBlock(operation) && !isPageMedia(operation) &&
  !isPageDisplay(operation) && operation.op !== 'page.component.configure-comparison' && operation.op !== 'page.component.configure-table-analysis' &&
  operation.op !== 'page.component.configure-table-query' && operation.op !== 'page.component.configure-chart-query' && !isResolution(operation) && !isResponsive(operation);

function record(value: unknown): DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as DataRecord : {};
}

function invalidDocument() {
  return cliError(409, 'PAGE_DOCUMENT_INVALID', '页面组件结构无法安全编辑');
}

export function readPageDocument(contentJson?: string) {
  let document: DataRecord;
  try {
    document = contentJson ? record(JSON.parse(contentJson)) : { componentList: [] };
  } catch {
    throw invalidDocument();
  }
  return indexedPage(document);
}

export function indexedPage(document: DataRecord) {
  if (!Array.isArray(document.componentList)) throw invalidDocument();

  const roots: unknown[] = document.componentList;
  const layers: Layer[] = [];
  const ids = new Set<string>();
  function visit(items: unknown[], parents: string[], parentLocked: boolean, collection: Layer['collection']) {
    for (const [index, item] of items.entries()) {
      const component = record(item);
      const { id } = component;
      if (typeof id !== 'string' || !id || ids.has(id)) throw invalidDocument();
      ids.add(id);
      const layer = describeLayer(component, id, parents, parentLocked, index, collection);
      layers.push(layer);
      for (const key of ['groupList', 'childrenList'] as const) {
        const children = component[key];
        if (Array.isArray(children)) visit(children, [...parents, id], layer.locked, key);
      }
    }
  }
  visit(roots, [], false, 'componentList');
  return { document, roots, layers };
}

function describeLayer(component: DataRecord, id: string, parents: string[], parentLocked: boolean, index = 0, collection: Layer['collection'] = 'componentList'): Layer {
  const type = String(record(component.chartConfig).key || component.key || '');
  const ownLocked = record(component.status).lock === true;
  return { id, type, parents, locked: parentLocked || ownLocked, ownLocked, component, index, collection };
}

function layerName({ component, type, id }: Layer) {
  return String(record(component.chartConfig).title || type || id);
}

export function runtimeLayerSummary(layer: Layer) {
  return { id: layer.id, name: layerName(layer), type: layer.type, parents: layer.parents, authorVisible: !record(layer.component.status).hide };
}

export function embeddedScene(layer: Layer) {
  const option = record(layer.component.option);
  const reference = Boolean(option.projectSource);
  return {
    id: layer.id,
    name: layerName(layer),
    parents: layer.parents,
    kind: reference ? 'reference' as const : 'embedded' as const,
    readOnly: reference || layer.locked || option.readonly === true || option.editMode === true,
  };
}

export function isEmbeddedScene({ component }: Layer) {
  return (component.key || record(component.chartConfig).key) === 'W3DEditor';
}

export function embeddedSceneDocument(layer: Layer) {
  const raw = record(layer.component.option).projectData;
  if (raw != null && raw !== record(raw)) {
    throw cliError(409, 'SCENE_DOCUMENT_INVALID', '内嵌三维场景结构无法安全编辑');
  }
  return record(raw);
}

function findEmbeddedScene(layers: Layer[], target: { id: string } | { name: string }) {
  const matches = layers.filter((layer) => isEmbeddedScene(layer) &&
    ('id' in target ? layer.id === target.id : layerName(layer) === target.name));
  if (matches.length > 1) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '请从同名三维图层中选择场景', {
      candidates: matches.slice(0, 50).map(embeddedScene), count: matches.length,
    });
  }
  if (!matches[0]) throw cliError(404, 'RESOURCE_NOT_FOUND', '页面内找不到目标三维图层');
  return matches[0];
}

function assertEmbeddedWritable(layer: Layer) {
  if (layer.locked) throw cliError(409, 'COMPONENT_LOCKED', '三维图层或其容器已锁定', { componentId: layer.id });
  if (embeddedScene(layer).readOnly) throw cliError(409, 'SCENE_READ_ONLY', '引用快照、只读场景或正在编辑的场景无法修改');
}

function pageSceneReferences(
  layers: Layer[], sceneId: string, removed: ReadonlySet<string>,
  readBlueprint: typeof import('@w3d/screen-core/blueprint').readComponentBlueprint,
): SceneRemovalReference[] {
  const references: SceneRemovalReference[] = [];
  for (const layer of layers) {
    const nodes = readBlueprint(layer.component)?.nodes;
    if (!Array.isArray(nodes)) continue;
    for (const [index, raw] of nodes.entries()) {
      const node = record(raw), data = record(node.data);
      const path = ['events', 'blueprint', 'nodes', String(index), 'data'];
      const add = (value: unknown, field: string[]) => {
        if (typeof value === 'string' && removed.has(value)) {
          references.push({ componentId: value, ownerId: layer.id, path: [...path, ...field] });
        }
      };
      const filter = record(data.w3dTargetFilter);
      if (layer.id === sceneId && node.type === 'eventTrigger' && filter.mode === 'component' && Array.isArray(filter.componentIds)) {
        filter.componentIds.forEach((id, index) => add(id, ['w3dTargetFilter', 'componentIds', String(index)]));
      }
      if (node.type === 'action' && record(data.action).id === 'triggerComponentEvent' &&
          Array.isArray(data.targetComponents) && data.targetComponents[0] === sceneId) {
        add(record(data.actionConfig).sceneComponentId, ['actionConfig', 'sceneComponentId']);
      }
    }
  }
  return references;
}

function pageSceneRemovals(changes: PageChange[]) {
  const removals = new Map<string, SceneRemovalTarget[]>();
  for (const change of changes) {
    if (!('kind' in change) || change.kind !== 'scene') continue;
    const removed = sceneRemovals(change);
    if (removed.length) removals.set(change.id, [...(removals.get(change.id) ?? []), ...removed]);
  }
  if (!removals.size) return removals;
  for (const change of changes) {
    if (!('kind' in change) || change.kind !== 'scene') continue;
    for (const target of removals.get(change.id) ?? []) {
      const name = change.differences.find(diff => diff.id === target.id)?.previous?.name.trim();
      if (name && !target.aliases.includes(name)) target.aliases.push(name);
    }
  }
  return removals;
}

async function assertPageSceneReferences(content: string | undefined, removals: Map<string, SceneRemovalTarget[]>) {
  if (!removals.size) return;
  const { layers } = readPageDocument(content);
  const { readComponentBlueprint } = await import('@w3d/screen-core/blueprint');
  for (const [sceneId, removed] of removals) {
    const layer = layers.find(item => item.id === sceneId && isEmbeddedScene(item));
    if (!layer) continue;
    const scene = embeddedSceneDocument(layer);
    assertSceneRemovalReferences(scene, sceneComponents(scene), removed,
      pageSceneReferences(layers, sceneId, new Set(removed.map(item => item.id)), readComponentBlueprint));
  }
}

function layerFields(layer: Layer): Required<LayerSnapshot> {
  const { component, type } = layer;
  const opacity = record(component.styles).opacity;
  const text = record(component.option).dataset;
  return {
    name: layerName(layer),
    hidden: Boolean(record(component.status).hide),
    opacity: typeof opacity === 'number' ? opacity : 1,
    text: canEditStaticText(component, type) && typeof text === 'string' ? text : null,
    layer: normalizePageDisplayLayer(component.layer),
  };
}

export function layerSummary(layer: Layer) {
  const { id, type, parents, locked, ownLocked, component, index, collection } = layer;
  const { name, hidden, opacity, layer: displayLayer } = layerFields(layer);
  const dataBinding = dataBindingSummary(component);
  const dataAccessBinding = readPageDataAccess(component);
  const displaySettings = readPageDisplay(type, component);
  const comparisonSettings = supportsComparison(type) ? comparisonSummary(type, record(component.option)) : undefined;
  const tableAnalysis = type === 'TablesBasic' ? tableAnalysisSummary(record(component.option)) : undefined;
  const tableQuery = type === 'TablesBasic' ? biPageQuerySummary(component) : undefined;
  const chartKind = chartQueryKind(type);
  const chartQuery = chartKind ? chartQuerySummary(type, component) : undefined;
  const staticData = readPageStaticData(type, component);
  const variableBindings = pageVariableBindings(component);
  const controlBinding = controlValueBinding(component);
  const eventTargets = pageEventTargetActions(layer);
  const media = pageLayerMedia(layer, locked);
  const stream = pageStreamSummary(layer);
  const { x, y, w, h } = record(component.attr);
  return {
    id, name, type, parents, index, collection,
    ...([x, y, w, h].every(Number.isFinite) ? { bounds: { x, y, w, h } } : {}),
    group: Array.isArray(component.groupList), container: Array.isArray(component.childrenList),
    locked, ownLocked, hidden, opacity, textEditable: !locked && canEditStaticText(component, type),
    layer: displayLayer, layerAssignable: !locked && parents.length === 0,
    responsiveConstraints: componentResponsiveConstraints(component), appearance: componentAppearanceSummary(component),
    modelBindable: !locked && dataBindingChannels(type).length > 0 && !metricBindingIssue(type, component) && !tableAnalysisBindingIssue(type, component) &&
      !((isPeriodComparison(type, component) || requiresTableAnalysisRows(type, record(component.option))) && comparisonSourceIssue(component)),
    ...(eventTargets.length ? { eventTargets } : {}),
    ...(media.length ? { media } : {}), ...(stream ? { streamSource: stream } : {}),
    ...(dataBinding ? { dataBinding } : {}),
    ...(dataAccessBinding ? { dataAccessBinding } : {}),
    ...(displaySettings ? { displaySettings, canConfigureDisplay: !locked } : {}),
    ...(comparisonSettings ? { comparisonSettings, canConfigureComparison: !locked } : {}),
    ...(tableAnalysis ? { tableAnalysis, canConfigureTableAnalysis: !locked, canConfigureTableQuery: !locked && tableAnalysis.mode === 'records' } : {}),
    ...(tableQuery ? { tableQuery } : {}),
    ...(chartKind ? { canConfigureChartQuery: !locked, chartQueryKind: chartKind } : {}),
    ...(chartQuery ? { chartQuery } : {}),
    ...(staticData ? { staticData, canSetStaticData: !locked } : {}),
    ...(controlBinding ? { valueBinding: { field: 'value', acceptedTypes: controlBinding.acceptedTypes, canBind: !locked && controlBinding.acceptedTypes.length > 0 } } : {}),
    ...(variableBindings.length ? { variableBindings } : {}),
  };
}

function setFields({ component, type, parents }: Layer, fields: LayerFields) {
  if (fields.text !== undefined && !canEditStaticText(component, type)) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '文本修改只适用于使用静态数据的文本组件');
  }
  if (fields.layer !== undefined && parents.length > 0) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '子图层跟随顶层组件的显示层');
  }
  if (fields.name !== undefined) component.chartConfig = { ...record(component.chartConfig), title: fields.name };
  if (fields.hidden !== undefined) component.status = { ...record(component.status), hide: fields.hidden };
  if (fields.opacity !== undefined) component.styles = { ...record(component.styles), opacity: fields.opacity };
  if (fields.text !== undefined) component.option = { ...record(component.option), dataset: fields.text };
  if (fields.layer !== undefined) component.layer = fields.layer;
}

function diffFields(id: string, before: Required<LayerSnapshot>, after: Required<LayerSnapshot>): PageChange | undefined {
  const patch: LayerFields = {
    ...(before.name === after.name ? {} : { name: after.name }),
    ...(before.hidden === after.hidden ? {} : { hidden: after.hidden }),
    ...(before.opacity === after.opacity ? {} : { opacity: after.opacity }),
    ...(after.text === null || before.text === after.text ? {} : { text: after.text }),
    ...(before.layer === after.layer ? {} : { layer: after.layer }),
  };
  const fields = Object.keys(patch) as (keyof LayerFields)[];
  if (fields.length === 0) return undefined;
  if (fields.length === 1 && patch.name !== undefined) return { id, previousName: before.name, name: patch.name };
  return {
    kind: 'update', id, patch,
    previous: Object.fromEntries(fields.map((field) => [field, before[field]])),
  };
}

function resolveLayer(layers: Layer[], byId: ReadonlyMap<string, Layer>, aliases: ReadonlyMap<string, string>, target: LayerTarget) {
  const matches = 'name' in target ? layers.filter(layer => layerName(layer) === target.name) : [];
  if (matches.length > 1) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '请从同名组件中选择目标', {
      candidates: matches.slice(0, 50).map(({ id, type, parents }) => ({ id, type, parents })), count: matches.length,
    });
  }
  const layer = 'name' in target ? matches[0] : byId.get('id' in target ? target.id : aliases.get(target.ref) ?? '');
  if (!layer) throw cliError(404, 'RESOURCE_NOT_FOUND', '页面内找不到目标组件');
  return layer;
}

function resolveEditableLayer(layers: Layer[], byId: ReadonlyMap<string, Layer>, aliases: ReadonlyMap<string, string>, target: LayerTarget) {
  const layer = resolveLayer(layers, byId, aliases, target);
  if (layer.locked) throw cliError(409, 'COMPONENT_LOCKED', '目标图层已锁定', { componentId: layer.id });
  return layer;
}

function resolveStructure(operation: CliPageStructureOperation, layers: Layer[], aliases: Map<string, string>, resolutionAliases: ReadonlyMap<string, string>): LayerStep | LayerCopyStep {
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const resolve = (target: LayerTarget) => resolveEditableLayer(layers, byId, aliases, target);
  const targets = operation.op === 'page.component.set-rect' ? [operation.target] : operation.targets;
  const selected = targets.map(resolve), ids = selected.map(layer => layer.id);
  if (new Set(ids).size !== ids.length) throw cliError(400, 'INVALID_ARGUMENT', '图层目标重复');
  const resolution = 'resolution' in operation && operation.resolution !== undefined ? resolveResolutionKey(operation.resolution, resolutionAliases) : null;
  switch (operation.op) {
    case 'page.component.copy':
      if (operation.ref && aliases.has(operation.ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内引用名称重复');
      return { operation: operation.op, ids, ref: operation.ref, offset: operation.offset, targetLayer: operation.targetLayer };
    case 'page.component.remove': {
      const roots = new Set(ids);
      const locked = layers.find(layer => layer.locked && layer.parents.some(id => roots.has(id)));
      if (locked) throw cliError(409, 'COMPONENT_LOCKED', '所选图层下有锁定的子图层', { componentId: locked.id });
      return { operation: operation.op, ids };
    }
    case 'page.component.reorder': return { operation: operation.op, ids, order: operation.order };
    case 'page.component.group': {
      if (operation.ref && aliases.has(operation.ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内引用名称重复');
      const groupId = randomUUID();
      if (operation.ref) aliases.set(operation.ref, groupId);
      return { operation: operation.op, ids, groupId, container: operation.container, name: operation.name, ref: operation.ref };
    }
    case 'page.component.ungroup':
      if (selected.some(({ component }) => !Array.isArray(component.groupList) && !Array.isArray(component.childrenList))) {
        throw cliError(409, 'LAYER_STRUCTURE_INVALID', '解除组合需要已有组合或容器');
      }
      return { operation: operation.op, ids };
    case 'page.component.reparent': return { operation: operation.op, ids, parentId: operation.parent ? resolve(operation.parent).id : null };
    case 'page.component.place': return { operation: operation.op, ids, anchorId: resolve(operation.anchor).id, position: operation.position };
    case 'page.component.set-rect': return { operation: operation.op, ids, resolution, rect: operation.rect };
    case 'page.component.move': return { operation: operation.op, ids, resolution, dx: operation.dx, dy: operation.dy };
    case 'page.component.align': return { operation: operation.op, ids, resolution, alignment: operation.alignment, to: operation.to };
    case 'page.component.distribute': return { operation: operation.op, ids, resolution, axis: operation.axis };
  }
}

export async function planPageChanges(
  contentJson: string | undefined, operations: CliPageDraftOperation[],
  models?: ModelBindings, dataModels?: ReadonlyMap<string, DataModel>, accesses?: DataAccessBindings, library?: LibraryBindings,
  canvas: LayerCanvas = {},
  projectPages?: ReadonlySet<string>,
  backgrounds?: SceneBackgroundBindings,
  media?: PageMediaBindings,
  analysis?: DataAccessAnalysisService,
) {
  const usesLayerTools = operations.some(operation => isStructure(operation) || isResolution(operation) ||
    operation.op === 'page.component.set-resolution-override' || operation.op === 'page.component.configure-table-query' ||
    operation.op === 'page.component.configure-chart-query' || operation.op === 'page.container.configure-layout');
  const eventEditing = operations.some(operation => isPageEvent(operation) || operation.op === 'page.variable.update' || operation.op === 'page.variable.remove');
  const aliases = new Map<string, string>(), variableAliases = new Map<string, string>();
  const sceneAliases = new Map<string, SceneAliases>();
  if (operations.every(isOrdinary)) {
    const changes = planOrdinaryChanges(contentJson, operations, aliases, variableAliases, sceneAliases, models, dataModels, accesses, library, backgrounds);
    const removals = pageSceneRemovals(changes);
    if (removals.size) await assertPageSceneReferences(applyStoredPageChanges(contentJson, changes), removals);
    return changes;
  }
  const tools = usesLayerTools ? await import('@w3d/screen-core/author-layers') : undefined;
  const resolutionAliases = new Map<string, string>();
  const eventTools = eventEditing ? await import('@w3d/screen-core/blueprint') : undefined;
  const changes: PageChange[] = [];
  let current = contentJson;
  let ordinary: OrdinaryOperation[] = [];
  const flushOrdinary = () => {
    if (!ordinary.length) return;
    const planned = planOrdinaryChanges(current, ordinary, aliases, variableAliases, sceneAliases, models, dataModels, accesses, library, backgrounds);
    changes.push(...planned);
    current = applyStoredPageChanges(current, planned);
    ordinary = [];
  };
  for (const operation of operations) {
    if (isOrdinary(operation)) {
      ordinary.push(operation);
      continue;
    }
    flushOrdinary();
    const { document, layers } = readPageDocument(current);
    let change: PageChange | undefined;
    if (operation.op === 'page.component.set-locked') {
      const layer = resolveLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      if (layer.ownLocked !== operation.locked) {
        layer.component.status = { ...record(layer.component.status), lock: operation.locked };
        change = { kind: 'page-lock', id: layer.id, previous: layer.ownLocked, next: operation.locked };
      }
    } else if (operation.op === 'page.canvas.update') {
      change = planPageCanvasChange(document, operation.patch);
    } else if (operation.op === 'page.component.configure-appearance') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageAppearanceChange(layer, operation.patch);
    } else if (operation.op === 'page.container.configure-layout') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planContainerLayoutChange(layer, operation.patch, tools!);
    } else if (isResolution(operation)) {
      change = planPageResolutionChange(document, operation, resolutionAliases, tools!, canvas);
    } else if (isResponsive(operation)) {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageResponsiveChange(document, layer, operation, resolutionAliases, tools, canvas);
    } else if (operation.op === 'page.media.set-stream') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageStreamChange(layer, operation.source);
    } else if (isPageMedia(operation)) {
      const { binding } = operation;
      const target = 'target' in binding ? resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, binding.target) : undefined;
      change = planPageMediaChange(document, binding, target, media);
    } else if (isPageDisplay(operation)) {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      const previousEventType = eventValueFields(layer.component, 'dataChange').value;
      change = planPageDisplay(layer.id, layer.type, layer.component, operation.settings);
      if (change) await assertChoiceEventValueType(layer.component, previousEventType, layer.id);
    } else if (operation.op === 'page.component.configure-comparison') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageComparison(layer.id, layer.type, layer.component, operation.settings);
    } else if (operation.op === 'page.component.configure-table-analysis') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planTableAnalysis(layer.id, layer.type, layer.component, operation.settings);
    } else if (operation.op === 'page.component.configure-table-query') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = await planTableQuery(layer.id, layer.type, layer.component, operation,
        operation.dataAccess ? accesses?.get(operation.dataAccess.id) : undefined, analysis, tools!);
    } else if (operation.op === 'page.component.configure-chart-query') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = await planChartQuery(layer.id, layer.type, layer.component, operation,
        operation.dataAccess ? accesses?.get(operation.dataAccess.id) : undefined, analysis, tools!);
    } else if (operation.op === 'page.component.set-static-data') {
      const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageStaticData(layer.id, layer.type, layer.component, operation.data);
    } else if (isPageBlock(operation)) {
      const target = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target);
      change = planPageBlockChange(document, layers, target, operation);
    } else if (isPageEvent(operation)) {
      const byId = new Map(layers.map(item => [item.id, item]));
      const target = resolveEditableLayer(layers, byId, aliases, operation.target);
      change = planPageEventChange(document, target, operation, {
        component: selector => resolveLayer(layers, byId, aliases, selector),
        variable: selector => resolvePageVariable(document, selector, variableAliases),
        pageExists: pageUid => projectPages?.has(pageUid) === true,
      }, eventTools!);
    } else if (isPageVariable(operation)) {
      let componentId: string | undefined;
      if (operation.op === 'page.variable.bind' && operation.target.kind === 'component') {
        const layer = resolveEditableLayer(layers, new Map(layers.map(item => [item.id, item])), aliases, operation.target.component);
        if (operation.target.field === 'dataset' && operation.variable && !canEditStaticText(layer.component, layer.type)) {
          throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '变量数据集绑定适用于使用静态数据的文本组件');
        }
        componentId = layer.id;
      }
      change = planPageVariableChange(document, operation, variableAliases, componentId, eventTools ? { layers, tools: eventTools } : undefined);
      if (change?.kind === 'page-variable') {
        const affected = new Set(change.effects.componentIds);
        layers.filter(layer => affected.has(layer.id) && isEmbeddedScene(layer)).forEach(assertEmbeddedWritable);
      }
    } else {
      change = planLayerStructure(document, resolveStructure(operation, layers, aliases, resolutionAliases), tools!, canvas);
      if (change?.copy && operation.op === 'page.component.copy' && operation.ref) aliases.set(operation.ref, change.id);
    }
    if (change) {
      changes.push(change);
      current = JSON.stringify(document);
    }
  }
  flushOrdinary();
  await assertPageSceneReferences(current, pageSceneRemovals(changes));
  await assertPageLayerReferences(current, changes);
  return changes;
}

async function assertPageLayerReferences(content: string | undefined, changes: PageChange[]) {
  const removed = new Set(changes.flatMap(change => 'kind' in change && change.kind === 'structure' && change.step.operation === 'page.component.remove'
    ? change.differences.flatMap(({ id, next }) => next === null ? [id] : []) : []));
  if (!removed.size) return;
  const { document, layers } = readPageDocument(content);
  await assertPageLayerRemovalReferences(document, layers, removed);
}

function planOrdinaryChanges(
  contentJson: string | undefined, operations: OrdinaryOperation[], aliases: Map<string, string>,
  variableAliases: ReadonlyMap<string, string>, sceneAliases: Map<string, SceneAliases>,
  models?: ModelBindings, dataModels?: ReadonlyMap<string, DataModel>, accesses?: DataAccessBindings, library?: LibraryBindings,
  backgrounds?: SceneBackgroundBindings,
) {
  const { document, roots, layers } = readPageDocument(contentJson);
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const before = new Map<string, Required<LayerSnapshot>>();
  const additions: Addition[] = [];
  const scenePlanners = new Map<string, ReturnType<typeof createScenePlanner>>();
  const bindings = new Map<string, DataBindingChange | PageDataAccessChange | PageDataUnbindChange>();
  for (const operation of operations) {
    if ('scene' in operation) {
      const layer = findEmbeddedScene(layers, operation.scene);
      assertEmbeddedWritable(layer);
      let planner = scenePlanners.get(layer.id);
      if (!planner) {
        const scope = sceneAliases.get(layer.id) ?? createSceneAliases();
        sceneAliases.set(layer.id, scope);
        planner = createScenePlanner(embeddedSceneDocument(layer), models, accesses, {
          raw: record(document.editCanvasConfig).variables, aliases: variableAliases,
        }, scope, backgrounds);
        scenePlanners.set(layer.id, planner);
      }
      planner.add(operation);
      continue;
    }
    if (operation.op === 'page.component.add' || isLibraryInsert(operation)) {
      const { name, position, ref } = operation;
      if (ref && aliases.has(ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内引用名称重复');
      const addition = operation.op === 'page.component.add'
        ? { component: newLayer(operation.componentType, position), library: undefined }
        : materializeLibraryComponent(library!, operation, {
          componentList: roots as Parameters<LibraryBindings['factories']['createCombinationGroup']>[1]['componentList'],
          editCanvasConfig: { width: 1920, height: 1080, ...record(document.editCanvasConfig) },
        }, randomUUID);
      const { component } = addition;
      const id = component.id;
      const layer = describeLayer(component, id, [], false, roots.length);
      if (name !== undefined) setFields(layer, { name });
      byId.set(id, layer);
      layers.push(layer);
      roots.push(component);
      if (ref) aliases.set(ref, id);
      additions.push({ kind: 'add', id, type: layer.type, ref, component, ...(addition.library ? { library: addition.library } : {}) });
      continue;
    }

    const layer = resolveEditableLayer(layers, byId, aliases, operation.target);
    if (operation.op === 'page.component.unbind-data') {
      if (bindings.has(layer.id)) throw cliError(400, 'INVALID_ARGUMENT', '同一个计划只能对指定组件设置一次数据绑定');
      const change = planPageDataUnbind(layer.id, layer.type, layer.component, operation);
      if (change) bindings.set(layer.id, change);
      continue;
    }
    if (operation.op === 'page.component.bind-data-access') {
      if (bindings.has(layer.id)) throw cliError(400, 'INVALID_ARGUMENT', '同一个计划只能对指定组件设置一次数据绑定');
      const access = accesses?.get(operation.dataAccess.id);
      if (!access) throw new Error('Missing authorized data access binding');
      const change = planPageDataAccess(layer.id, layer.type, layer.component, operation, access);
      if (change) bindings.set(layer.id, change);
      continue;
    }
    if (operation.op === 'page.component.bind-model') {
      if (bindings.has(layer.id)) throw cliError(400, 'INVALID_ARGUMENT', '同一个计划只能对指定组件绑定一次模型');
      const model = dataModels?.get(operation.dataModel.id);
      if (!model) throw new Error('Missing authorized data model binding');
      const change = prepareDataBinding(layer.id, layer.type, layer.component, operation, model);
      if (change) bindings.set(layer.id, change);
      continue;
    }
    if (!before.has(layer.id)) before.set(layer.id, layerFields(layer));
    setFields(layer, operation.op === 'page.component.rename' ? { name: operation.name } : operation.patch);
  }

  const addedIds = new Set(additions.map(({ id }) => id));
  const changes: PageChange[] = [...additions];
  for (const [id, initial] of before) {
    if (addedIds.has(id)) continue;
    const change = diffFields(id, initial, layerFields(byId.get(id)!));
    if (change) changes.push(change);
  }
  for (const [id, planner] of scenePlanners) {
    const change = planner.change(id);
    if (change) changes.push(change);
  }
  return [...changes, ...bindings.values()];
}

function newLayer(type: string, position?: { x: number; y: number }) {
  const defaults = structuredClone(assertAddable(type));
  return { ...defaults, id: randomUUID(), attr: { ...record(defaults.attr), ...position } };
}

export function summarizePageChanges(changes: PageChange[]) {
  return changes.map((change) => {
    if ('kind' in change && change.kind === 'scene') {
      return { kind: 'scene', id: change.id, components: change.differences,
        ...(change.variables ? { variables: change.variables } : {}), ...(change.events ? { events: change.events } : {}),
        ...(change.cameras ? { cameras: change.cameras } : {}),
        ...(change.settings ? { settings: change.settings } : {}) };
    }
    if ('kind' in change && change.kind === 'page-variable') {
      const { kind, id, operation, difference, effects } = change;
      return { kind, id, operation, ...difference, ...effects };
    }
    if ('kind' in change && change.kind === 'page-event') {
      const { kind, id, operation, trigger, previous, next } = change;
      return { kind, id, operation, trigger, previous, next };
    }
    if ('kind' in change && change.kind === 'page-block') {
      const { kind, id, blockKey, parameters, channels } = change;
      return { kind, id, blockKey, parameters, channels };
    }
    if ('kind' in change && change.kind === 'page-media') {
      const { kind, id, slot, previous, next } = change;
      return { kind, ...(slot === 'background' ? {} : { id }), slot, previous, next };
    }
    if ('kind' in change && change.kind === 'page-canvas') {
      const { kind, previous, next } = change;
      return { kind, previous, next };
    }
    if ('kind' in change && (change.kind === 'page-container-layout' || change.kind === 'page-appearance' || change.kind === 'page-stream')) {
      const { kind, id, previous, next } = change;
      return { kind, id, previous, next };
    }
    if ('kind' in change && change.kind === 'page-resolution') {
      const { kind, step, previous, next, created } = change;
      return { kind, operation: step.op, ...('key' in step ? { key: step.key } : {}), previous, next, ...(created ? { created } : {}) };
    }
    if ('kind' in change && change.kind === 'page-responsive') {
      const { kind, id, step, previous, next } = change;
      return { kind, id, operation: step.op, ...('resolution' in step ? { resolution: step.resolution } : {}), previous, next };
    }
    if ('kind' in change && change.kind === 'structure') {
      const { id, step, differences } = change;
      const { operation, ids } = step;
      return { kind: change.kind, id, operation, targets: ids, count: differences.length, differences: differences.slice(0, 50),
        ...('resolution' in step ? { resolution: step.resolution } : {}),
        ...(change.copy ? { copies: change.copy.mappings.slice(0, 50), ...(step.operation === 'page.component.copy' ? { ref: step.ref } : {}) } : {}),
        ...(step.operation === 'page.component.group' ? { groupId: step.groupId, ref: step.ref, container: step.container } : {}) };
    }
    if ('kind' in change && (change.kind === 'data-binding' || change.kind === 'page-data-access' || change.kind === 'page-data-unbind' || change.kind === 'page-display' || change.kind === 'page-comparison' || change.kind === 'page-table-analysis' || change.kind === 'page-table-query' || change.kind === 'page-chart-query' || change.kind === 'page-static-data')) {
      const { kind, id, type, previous, next } = change;
      return { kind, id, type, previous, next };
    }
    if (!('kind' in change) || change.kind !== 'add') return change;
    const { kind, id, type, ref, component, library } = change;
    const { x, y, w, h } = record(component.attr);
    return { kind, id, type, ref, bounds: { x, y, w, h }, ...layerFields(describeLayer(component, id, [], false)),
      ...(library ? { library: { id: library.id, kind: library.kind, version: library.version } } : {}) };
  });
}

export async function applyPageChanges(contentJson: string | undefined, changes: PageChange[], canvas: LayerCanvas = {}) {
  const needsTools = changes.some(change => 'kind' in change && (change.kind === 'structure' ||
    change.kind === 'page-table-query' || change.kind === 'page-chart-query' || change.kind === 'page-container-layout' ||
    change.kind === 'page-responsive' && change.step.op === 'page.component.set-resolution-override'));
  const tools = needsTools ? await import('@w3d/screen-core/author-layers') : undefined;
  const result = applyStoredPageChanges(contentJson, changes, tools, canvas);
  await assertPageSceneReferences(result, pageSceneRemovals(changes));
  await assertPageLayerReferences(result, changes);
  return result;
}

function applyStoredPageChanges(contentJson: string | undefined, changes: PageChange[], tools?: LayerTools, canvas: LayerCanvas = {}) {
  let { document, roots, layers } = readPageDocument(contentJson);
  let byId = new Map(layers.map((layer) => [layer.id, layer]));
  for (const change of changes) {
    if ('kind' in change && change.kind === 'page-appearance') {
      applyPageAppearanceChange(byId.get(change.id), change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-container-layout') {
      applyContainerLayoutChange(byId.get(change.id), change, tools!);
      continue;
    }
    if ('kind' in change && change.kind === 'page-responsive') {
      applyPageResponsiveChange(document, byId.get(change.id), change, tools, canvas);
      continue;
    }
    if ('kind' in change && change.kind === 'page-resolution') {
      applyPageResolutionChange(document, change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-canvas') {
      applyPageCanvasChange(document, change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-stream') {
      applyPageStreamChange(byId.get(change.id), change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-media') {
      const layer = change.slot === 'background' ? undefined : indexedPage(document).layers.find(item => item.id === change.id);
      applyPageMediaChange(document, layer?.component, change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-block') {
      ({ roots, layers } = indexedPage(document));
      byId = new Map(layers.map(layer => [layer.id, layer]));
      applyPageBlockChange(document, layers, change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-event') {
      const layer = byId.get(change.id);
      if (!layer || layer.locked) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '事件所属组件已变化，请重新预检');
      applyPageEventChange(document, layer.component, change);
      continue;
    }
    if ('kind' in change && change.kind === 'page-variable') {
      applyPageVariableChange(document, change);
      continue;
    }
    if ('kind' in change && (change.kind === 'structure' || change.kind === 'page-lock')) {
      if (change.kind === 'structure') {
        applyLayerStructure(document, change, tools!, canvas);
      } else {
        const layer = byId.get(change.id);
        if (!layer || layer.ownLocked !== change.previous) {
          throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '图层锁定状态已变化，请重新预检');
        }
        layer.component.status = { ...record(layer.component.status), lock: change.next };
      }
      ({ roots, layers } = indexedPage(document));
      byId = new Map(layers.map(layer => [layer.id, layer]));
      continue;
    }
    if ('kind' in change && change.kind === 'scene') {
      const layer = findEmbeddedScene(layers, { id: change.id });
      assertEmbeddedWritable(layer);
      const projectData = applySceneChange(embeddedSceneDocument(layer), change, record(document.editCanvasConfig).variables);
      layer.component.option = { ...record(layer.component.option), projectData };
      continue;
    }
    if ('kind' in change && change.kind === 'add') {
      if (!change.library) assertAddable(change.type);
      if (byId.has(change.id)) throw invalidDocument();
      const component = structuredClone(change.component);
      const layer = describeLayer(component, change.id, [], false, roots.length);
      layers.push(layer);
      byId.set(change.id, layer);
      roots.push(component);
      continue;
    }
    if ('kind' in change && (change.kind === 'data-binding' || change.kind === 'page-data-access' || change.kind === 'page-data-unbind' || change.kind === 'page-display' || change.kind === 'page-comparison' || change.kind === 'page-table-analysis' || change.kind === 'page-table-query' || change.kind === 'page-chart-query' || change.kind === 'page-static-data')) {
      const layer = byId.get(change.id);
      if (!layer || layer.locked || layer.type !== change.type) {
        throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '目标图层已变化，请重新预检');
      }
      if (change.kind === 'page-data-access') applyPageDataAccess(layer.component, change);
      else if (change.kind === 'page-data-unbind') applyPageDataUnbind(layer.component, change);
      else if (change.kind === 'page-display') applyPageDisplay(layer.component, change);
      else if (change.kind === 'page-comparison') applyPageComparison(layer.component, change);
      else if (change.kind === 'page-table-analysis') applyTableAnalysis(layer.component, change);
      else if (change.kind === 'page-table-query') applyTableQuery(layer.component, change, tools!);
      else if (change.kind === 'page-chart-query') applyChartQuery(layer.component, change, tools!);
      else if (change.kind === 'page-static-data') applyPageStaticData(layer.component, change);
      else applyDataBinding(layer.component, change);
      continue;
    }
    // 兼容升级前签发的改名计划，按相同的原值校验提交。
    const update: Update = 'kind' in change ? change : {
      kind: 'update', id: change.id, previous: { name: change.previousName }, patch: { name: change.name },
    };
    const layer = byId.get(update.id);
    if (!layer || layer.locked) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '目标图层已变化，请重新预检');
    const current = layerFields(layer);
    if (Object.entries(update.previous).some(([field, value]) => current[field as keyof LayerSnapshot] !== value)) {
      throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '目标属性已变化，请重新预检');
    }
    setFields(layer, update.patch);
  }
  return JSON.stringify(document);
}
