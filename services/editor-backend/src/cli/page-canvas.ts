import { cliPageCanvasColorSchema, cliPageCanvasScaleSchema, type CliPageCanvasOperation } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type CanvasPatch = CliPageCanvasOperation['patch'];

function pageCanvas(document: DataRecord): DataRecord {
  const canvas = document.editCanvasConfig;
  return canvas && typeof canvas === 'object' && !Array.isArray(canvas) ? canvas as DataRecord : {};
}

function filterNumber(value: unknown, fallback: number) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : fallback;
}

export function normalizePageDisplayLayer(value: unknown) {
  return Math.max(0, Math.floor(filterNumber(value, 0)));
}

export function pageCanvasSettings(document: DataRecord) {
  const canvas = pageCanvas(document);
  const color = cliPageCanvasColorSchema.safeParse(canvas.background);
  const scale = cliPageCanvasScaleSchema.safeParse(canvas.previewScaleType);
  return {
    name: typeof canvas.projectName === 'string' ? canvas.projectName : '',
    layoutMode: canvas.layoutMode === 'flow' ? 'flow' as const : 'free' as const,
    previewScaleType: scale.data ?? 'fit',
    displayLayer: normalizePageDisplayLayer(canvas.displayLayer),
    backgroundMode: canvas.selectColor ? 'color' as const : 'image' as const,
    backgroundColor: color.data ?? null,
    hasCustomBackgroundColor: !color.success && Boolean(canvas.background),
    filterShow: Boolean(canvas.filterShow),
    opacity: typeof canvas.opacity === 'number' ? canvas.opacity : 1,
    saturate: filterNumber(canvas.saturate, 1),
    contrast: filterNumber(canvas.contrast, 1),
    hueRotate: filterNumber(canvas.hueRotate, 0),
    brightness: filterNumber(canvas.brightness, 1),
  };
}

function patchCanvas(canvas: DataRecord, { name, backgroundColor, backgroundMode, ...settings }: CanvasPatch) {
  const next: DataRecord = { ...canvas, ...settings };
  if (name !== undefined) next.projectName = name;
  if (backgroundMode !== undefined) next.selectColor = backgroundMode === 'color';
  if (backgroundColor === null) delete next.background;
  else if (backgroundColor !== undefined) next.background = backgroundColor;
  return next;
}

export type PageCanvasChange = {
  kind: 'page-canvas'; id: 'canvas'; patch: CanvasPatch; previousHash: string;
  previous: ReturnType<typeof pageCanvasSettings>; next: ReturnType<typeof pageCanvasSettings>;
};

export function planPageCanvasChange(document: DataRecord, patch: CanvasPatch): PageCanvasChange | undefined {
  const canvas = pageCanvas(document);
  const next = patchCanvas(canvas, patch);
  if (isDeepStrictEqual(canvas, next)) return;
  const previous = pageCanvasSettings(document);
  document.editCanvasConfig = next;
  return { kind: 'page-canvas', id: 'canvas', patch, previousHash: projectRequestHash(canvas), previous, next: pageCanvasSettings(document) };
}

export function applyPageCanvasChange(document: DataRecord, change: PageCanvasChange) {
  const canvas = pageCanvas(document);
  if (projectRequestHash(canvas) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '画布设置已变化，请重新预检');
  }
  document.editCanvasConfig = patchCanvas(canvas, change.patch);
}
