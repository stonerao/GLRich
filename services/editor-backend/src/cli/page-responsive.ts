import { cliResponsiveAxisModeSchema, type CliComponentResponsiveOperation } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import { profilesIndex, resolveResolutionKey } from './page-resolutions';
import { layoutDocument, type LayerCanvas, type LayerTools } from './page-structure';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Layer = { id: string; component: DataRecord };
type ResolvedResponsiveStep = Omit<Extract<CliComponentResponsiveOperation, { op: 'page.component.configure-responsive' }>, 'target'>;
type ResolvedOverrideStep = Omit<Extract<CliComponentResponsiveOperation, { op: 'page.component.set-resolution-override' }>, 'target' | 'resolution'> & { resolution: string };
type ResolvedStep = ResolvedResponsiveStep | ResolvedOverrideStep;

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function componentResponsiveConstraints(component: DataRecord) {
  const config = record(component.responsive);
  return {
    enabled: Boolean(config.enabled), xMode: cliResponsiveAxisModeSchema.safeParse(config.xMode).data ?? 'scale',
    yMode: cliResponsiveAxisModeSchema.safeParse(config.yMode).data ?? 'scale', keepAspectRatio: Boolean(config.keepAspectRatio),
    minWidth: number(config.minWidth), maxWidth: number(config.maxWidth), minHeight: number(config.minHeight), maxHeight: number(config.maxHeight),
  };
}

export function componentResolutionOverride(profile: DataRecord, id: string) {
  const overrides = record(profile.componentOverrides);
  const raw = record(Object.hasOwn(overrides, id) ? overrides[id] : undefined);
  const result = { x: number(raw.x), y: number(raw.y), w: number(raw.w), h: number(raw.h), hidden: typeof raw.hide === 'boolean' ? raw.hide : null };
  return Object.values(result).some(value => value !== null) ? result : null;
}

function updateConstraints(component: DataRecord, patch: ResolvedResponsiveStep['patch']) {
  const current = record(component.responsive);
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  for (const [min, max] of [['minWidth', 'maxWidth'], ['minHeight', 'maxHeight']] as const) {
    if (!Object.hasOwn(patch, min) && !Object.hasOwn(patch, max)) continue;
    const lower = number(next[min]), upper = number(next[max]);
    if (lower !== null && upper !== null && lower > upper) {
      throw cliError(422, 'RESPONSIVE_SIZE_CONFLICT', '响应式最小尺寸不能超过最大尺寸', { min, max });
    }
  }
  if (!isDeepStrictEqual(next, current)) component.responsive = next;
}

function activeProfile(document: DataRecord, resolution: string, tools: LayerTools, canvas: LayerCanvas) {
  const profiles = record(document.editCanvasConfig).responsiveProfiles;
  const entries = Array.isArray(profiles) ? profiles : [];
  const index = profilesIndex(entries, resolution);
  if (!tools.activeResolutionProfiles(layoutDocument(document, canvas)).some(profile => profile.key === resolution)) {
    throw cliError(404, 'RESOLUTION_NOT_FOUND', '当前页面没有启用该分辨率档案', { resolution });
  }
  return record(entries[index]);
}

function updateOverride(profile: DataRecord, id: string, patch: ResolvedOverrideStep['patch'], tools: LayerTools) {
  if (patch === null) return tools.patchProfileComponentOverride(profile, id, null);
  const { hidden, ...fields } = patch;
  tools.patchProfileComponentOverride(profile, id, { ...fields, ...(hidden === undefined ? {} : { hide: hidden }) });
}

type ResponsiveSummary = ReturnType<typeof componentResponsiveConstraints> | ReturnType<typeof componentResolutionOverride>;
export type PageResponsiveChange = {
  kind: 'page-responsive'; id: string; step: ResolvedStep; previousHash: string; previous: ResponsiveSummary; next: ResponsiveSummary;
};

export function planPageResponsiveChange(document: DataRecord, layer: Layer, operation: CliComponentResponsiveOperation,
  aliases: ReadonlyMap<string, string>, tools: LayerTools | undefined, canvas: LayerCanvas): PageResponsiveChange | undefined {
  const previousHash = projectRequestHash(document);
  let step: ResolvedStep, previous: ResponsiveSummary, next: ResponsiveSummary;
  if (operation.op === 'page.component.configure-responsive') {
    step = { op: operation.op, patch: operation.patch };
    previous = componentResponsiveConstraints(layer.component);
    updateConstraints(layer.component, step.patch);
    next = componentResponsiveConstraints(layer.component);
  } else {
    const resolution = resolveResolutionKey(operation.resolution, aliases);
    step = { op: operation.op, resolution, patch: operation.patch };
    const profile = activeProfile(document, resolution, tools!, canvas);
    previous = componentResolutionOverride(profile, layer.id);
    updateOverride(profile, layer.id, step.patch, tools!);
    next = componentResolutionOverride(profile, layer.id);
  }
  if (projectRequestHash(document) === previousHash) return;
  return { kind: 'page-responsive', id: layer.id, step, previousHash, previous, next };
}

export function applyPageResponsiveChange(document: DataRecord, layer: (Layer & { locked: boolean }) | undefined, change: PageResponsiveChange,
  tools: LayerTools | undefined, canvas: LayerCanvas) {
  if (!layer || layer.locked || projectRequestHash(document) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '组件约束或档案覆写已变化，请重新预检');
  }
  const { step } = change;
  if (step.op === 'page.component.configure-responsive') updateConstraints(layer.component, step.patch);
  else updateOverride(activeProfile(document, step.resolution, tools!, canvas), layer.id, step.patch, tools!);
}
