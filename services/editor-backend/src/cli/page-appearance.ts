import type { CliPageAppearanceOperation } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Layer = { id: string; type: string; component: DataRecord; locked: boolean };
type AppearancePatch = CliPageAppearanceOperation['patch'];

function stylesOf(component: DataRecord): DataRecord {
  const styles = component.styles;
  return styles && typeof styles === 'object' && !Array.isArray(styles) ? styles as DataRecord : {};
}

function numeric(value: unknown, fallback = 0) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : fallback;
}

export function componentAppearanceSummary(component: DataRecord) {
  const styles = stylesOf(component);
  const animation = Array.isArray(styles.animations) ? styles.animations[0] : undefined;
  return {
    opacity: typeof styles.opacity === 'number' ? styles.opacity : 1,
    rotateZ: numeric(styles.rotateZ), rotateX: numeric(styles.rotateX), rotateY: numeric(styles.rotateY),
    skewX: numeric(styles.skewX), skewY: numeric(styles.skewY),
    blendMode: styles.blendMode === 'color-burn;' ? 'color-burn' : typeof styles.blendMode === 'string' ? styles.blendMode : 'normal',
    filterShow: Boolean(styles.filterShow), hueRotate: numeric(styles.hueRotate),
    saturate: numeric(styles.saturate, 1), contrast: numeric(styles.contrast, 1), brightness: numeric(styles.brightness, 1),
    animation: typeof animation === 'string' && animation.length ? animation : null,
  };
}

function patchStyles(styles: DataRecord, { animation, ...patch }: AppearancePatch) {
  const next: DataRecord = { ...styles, ...patch };
  if (animation !== undefined) next.animations = animation === null ? [] : [animation];
  return next;
}

type AppearanceSummary = ReturnType<typeof componentAppearanceSummary>;
export type PageAppearanceChange = {
  kind: 'page-appearance'; id: string; type: string; patch: AppearancePatch; previousHash: string;
  previous: AppearanceSummary; next: AppearanceSummary;
};

export function planPageAppearanceChange(layer: Layer, patch: AppearancePatch): PageAppearanceChange | undefined {
  const current = stylesOf(layer.component);
  const next = patchStyles(current, patch);
  if (isDeepStrictEqual(current, next)) return;
  const previous = componentAppearanceSummary(layer.component);
  layer.component.styles = next;
  return {
    kind: 'page-appearance', id: layer.id, type: layer.type, patch, previousHash: projectRequestHash(current),
    previous, next: componentAppearanceSummary(layer.component),
  };
}

export function applyPageAppearanceChange(layer: Layer | undefined, change: PageAppearanceChange) {
  if (!layer || layer.locked || layer.type !== change.type || projectRequestHash(stylesOf(layer.component)) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '目标组件外观已变化，请重新预检');
  }
  layer.component.styles = patchStyles(stylesOf(layer.component), change.patch);
}
