import { cliPageCanvasScaleSchema, type CliPageResolutionOperation } from '@w3d/contracts/schemas';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import { layoutDocument, type LayerCanvas, type LayerTools } from './page-structure';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type NewProfile = { key: string; name: string; width: number; height: number; previewScaleType?: string; componentOverrides: DataRecord };
type UpdatePatch = Extract<CliPageResolutionOperation, { op: 'page.resolution.update' }>['patch'];
type ResolvedStep =
  | { op: 'page.resolution.add'; profile: NewProfile }
  | { op: 'page.resolution.set-enabled'; enabled: boolean; profile?: NewProfile }
  | { op: 'page.resolution.update'; key: string; patch: UpdatePatch }
  | { op: 'page.resolution.remove' | 'page.resolution.clear-overrides'; key: string };
type ResolutionSummary = ReturnType<typeof pageResolutionSettings>;

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function pageResolutionSettings(document: DataRecord, canvas: LayerCanvas, tools: LayerTools) {
  const screen = layoutDocument(document, canvas);
  return {
    enabled: Boolean(screen.editCanvasConfig.responsiveEnabled),
    profiles: tools.resolutionProfiles(screen).map(({ key, name, width, height, componentOverrides, previewScaleType }) => ({
      key, name, width: Number.isFinite(width) ? width : null, height: Number.isFinite(height) ? height : null,
      previewScaleType: cliPageCanvasScaleSchema.safeParse(previewScaleType).data ?? null,
      overrideCount: Object.keys(record(componentOverrides)).length,
    })),
  };
}

export function profilesIndex(profiles: unknown[], key: string) {
  const first = profiles.findIndex(profile => record(profile).key === key);
  if (first < 0) throw cliError(404, 'RESOLUTION_NOT_FOUND', '当前页面没有该分辨率档案', { resolution: key });
  if (profiles.findLastIndex(profile => record(profile).key === key) !== first) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '存在重复的分辨率档案标识', { resolution: key });
  }
  return first;
}

export function resolveResolutionKey(target: string | { ref: string }, aliases: ReadonlyMap<string, string>) {
  if (typeof target === 'string') return target;
  const key = aliases.get(target.ref);
  if (!key) throw cliError(404, 'RESOLUTION_NOT_FOUND', '找不到批内分辨率档案引用', { ref: target.ref });
  return key;
}

function assertUniqueSize(settings: ResolutionSummary, width: number | null, height: number | null, exclude?: string) {
  if (settings.profiles.some(profile => profile.key !== exclude && profile.width === width && profile.height === height)) {
    throw cliError(409, 'RESOLUTION_SIZE_CONFLICT', '相同分辨率的档案已存在', { width, height });
  }
}

function resolutionState(config: DataRecord) {
  return [config.responsiveEnabled ?? null, config.responsiveProfiles ?? null];
}

function baseSize(value: number, fallback: number) {
  const dimension = Number(value);
  return Number.isFinite(dimension) && dimension > 0 ? dimension : fallback;
}

function applyStep(config: DataRecord, step: ResolvedStep): DataRecord {
  const profiles: unknown[] = Array.isArray(config.responsiveProfiles) ? config.responsiveProfiles : [];
  // 后续布局操作会修改档案覆写，已保存的计划须保持原值以便重放。
  if (step.op === 'page.resolution.add') return { ...config, responsiveProfiles: [...profiles, structuredClone(step.profile)] };
  if (step.op === 'page.resolution.set-enabled') {
    return { ...config, responsiveEnabled: step.enabled, ...(step.profile ? { responsiveProfiles: [...profiles, structuredClone(step.profile)] } : {}) };
  }
  const index = profilesIndex(profiles, step.key);
  if (step.op === 'page.resolution.remove') return { ...config, responsiveProfiles: profiles.filter((_, position) => position !== index) };
  const profile = { ...record(profiles[index]) };
  if (step.op === 'page.resolution.clear-overrides') {
    if (!Object.keys(record(profile.componentOverrides)).length) return config;
    profile.componentOverrides = {};
  } else if (step.op === 'page.resolution.update') {
    const { previewScaleType, ...dimensions } = step.patch;
    Object.assign(profile, dimensions);
    if (previewScaleType === null) delete profile.previewScaleType;
    else if (previewScaleType !== undefined) profile.previewScaleType = previewScaleType;
  }
  return { ...config, responsiveProfiles: profiles.map((item, position) => position === index ? profile : item) };
}

export type PageResolutionChange = {
  kind: 'page-resolution'; id: 'canvas'; step: ResolvedStep; previousHash: string;
  previous: ResolutionSummary; next: ResolutionSummary; created?: { key: string; ref?: string };
};

export function planPageResolutionChange(document: DataRecord, operation: CliPageResolutionOperation, aliases: Map<string, string>, tools: LayerTools, canvas: LayerCanvas): PageResolutionChange | undefined {
  const config = record(document.editCanvasConfig);
  const previous = pageResolutionSettings(document, canvas, tools);
  let step: ResolvedStep;
  let created: PageResolutionChange['created'];
  if (operation.op === 'page.resolution.add') {
    const { name, width, height, previewScaleType, ref } = operation;
    if (ref && aliases.has(ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内分辨率档案引用重复');
    assertUniqueSize(previous, width, height);
    const key = randomUUID();
    if (ref) aliases.set(ref, key);
    created = { key, ...(ref ? { ref } : {}) };
    step = { op: operation.op, profile: { key, name, width, height, ...(previewScaleType ? { previewScaleType } : {}), componentOverrides: {} } };
  } else if (operation.op === 'page.resolution.set-enabled') {
    const { enabled } = operation;
    const screen = layoutDocument(document, canvas);
    if (enabled && !tools.projectableProfiles(screen).length) {
      const width = baseSize(screen.editCanvasConfig.width, canvas.width ?? 1920);
      const height = baseSize(screen.editCanvasConfig.height, canvas.height ?? 1080);
      const key = randomUUID();
      created = { key };
      step = { op: operation.op, enabled, profile: { key, name: `${width} × ${height}`, width, height, componentOverrides: {} } };
    } else {
      if (previous.enabled === enabled) return;
      step = { op: operation.op, enabled };
    }
  } else {
    const key = resolveResolutionKey(operation.resolution, aliases);
    if (operation.op === 'page.resolution.update') {
      const profiles = Array.isArray(config.responsiveProfiles) ? config.responsiveProfiles : [];
      profilesIndex(profiles, key);
      const current = previous.profiles.find(profile => profile.key === key)!;
      const { width = current.width, height = current.height } = operation.patch;
      if (width !== current.width || height !== current.height) assertUniqueSize(previous, width, height, key);
      step = { op: operation.op, key, patch: operation.patch };
    } else step = { op: operation.op, key };
  }
  const next = applyStep(config, step);
  if (isDeepStrictEqual(config, next)) return;
  document.editCanvasConfig = next;
  return { kind: 'page-resolution', id: 'canvas', step, previousHash: projectRequestHash(resolutionState(config)), previous,
    next: pageResolutionSettings(document, canvas, tools), ...(created ? { created } : {}) };
}

export function applyPageResolutionChange(document: DataRecord, change: PageResolutionChange) {
  const config = record(document.editCanvasConfig);
  if (projectRequestHash(resolutionState(config)) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '分辨率档案已变化，请重新预检');
  }
  document.editCanvasConfig = applyStep(config, change.step);
}
