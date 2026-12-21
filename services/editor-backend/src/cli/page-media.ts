import type { CliPageMediaOperation } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { projectRequestHash } from '../projects/project-creation-requests';
import { fixedResourceKey, type BoundResource, type PageMediaType } from './assets';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Binding = CliPageMediaOperation['binding'];
type Slot = Binding['slot'];
type ComponentSlot = Exclude<Slot, 'background'>;
type Layer = { id: string; type: string; component: DataRecord };
export type PageMediaBindings = ReadonlyMap<string, BoundResource<PageMediaType>>;

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const slots: Record<string, ComponentSlot[]> = {
  Image: ['image'], Video: ['video', 'poster'], FlvPlayer: ['poster'], ImageCarousel: ['carousel'],
  WaterSystemMonitor: ['water-diagrams'],
  StationDomainMonitor: ['station-monitor-icons'],
  StationDisposalCenter: ['station-monitor-icons'],
  TextCommon: ['font'], TextParagraph: ['font', 'paragraph-background'],
  InputsButton: ['font', 'button-background', 'button-active-background'],
};
const slotType: Record<Slot, PageMediaType> = {
  background: 'image', image: 'image', video: 'video', poster: 'image', carousel: 'image',
  'water-diagrams': 'image',
  'station-monitor-icons': 'image',
  font: 'font', 'paragraph-background': 'image',
  'button-background': 'image', 'button-active-background': 'image',
};
const optionField: Record<ComponentSlot, string> = {
  image: 'dataset', video: 'dataset', carousel: 'dataset', poster: 'poster',
  'water-diagrams': 'diagramUrls',
  'station-monitor-icons': 'iconUrls',
  font: 'fontId', 'paragraph-background': 'backgroundImage',
  'button-background': 'bgImage', 'button-active-background': 'activeBgImage',
};
const referencePath = /^\/w3d-api\/resources\/([A-Za-z0-9_-]{1,64})\/versions\/([A-Za-z0-9_-]{1,71})\/file$/;

export function pageMediaSlots(type: string) {
  return Object.hasOwn(slots, type) ? slots[type] : [];
}

export function pageMediaReferences(binding: Binding) {
  const type = slotType[binding.slot];
  const references = 'resources' in binding ? binding.resources : binding.resource ? [binding.resource] : [];
  return references.map(reference => ({ type, reference }));
}

function source(value: unknown) {
  if (value == null || value === '') return { kind: 'empty' as const };
  const match = typeof value === 'string' && referencePath.exec(value);
  return match ? { kind: 'fixed' as const, resourceId: match[1], version: match[2] } : { kind: 'legacy' as const };
}

function componentSources(option: DataRecord, slot: ComponentSlot) {
  if (slot === 'carousel' && Array.isArray(option.dataset)) return option.dataset.map(source);
  if (slot === 'water-diagrams') return Array.isArray(option.diagramUrls) ? option.diagramUrls.map(source) : [];
  if (slot === 'station-monitor-icons') return Array.isArray(option.iconUrls) ? option.iconUrls.map(source) : [];
  if (slot === 'font' && typeof option.fontId === 'string' && option.fontId) {
    return [{ kind: 'font' as const, resourceId: option.fontId, fontFamily: typeof option.fontFamily === 'string' ? option.fontFamily : null }];
  }
  const value = source(option[optionField[slot]]);
  return value.kind === 'empty' ? [] : [value];
}

export function canSetMediaDataset(component: DataRecord) {
  return !record(component.variableBindings).dataset && Number(record(component.request).requestDataType ?? 0) === 0;
}

function supported({ component }: Layer, slot: ComponentSlot) {
  const field = optionField[slot];
  return field === 'dataset' ? canSetMediaDataset(component) : !record(component.variableBindings)[field];
}

export function pageLayerMedia(layer: Layer, locked: boolean) {
  const option = record(layer.component.option);
  return pageMediaSlots(layer.type).map(slot => ({ slot, editable: !locked && supported(layer, slot), sources: componentSources(option, slot) }));
}

export function pageBackgroundMedia(document: DataRecord) {
  const config = record(document.editCanvasConfig), value = source(config.backgroundImage);
  return { enabled: !config.selectColor && value.kind !== 'empty', source: value };
}

export type PageMediaChange = {
  kind: 'page-media'; id: string; slot: Slot; previousHash: string; resources: BoundResource<PageMediaType>[];
  previous: ReturnType<typeof pageBackgroundMedia> | ReturnType<typeof componentSources>;
  next: ReturnType<typeof pageBackgroundMedia> | ReturnType<typeof componentSources>;
};

function componentPatch(slot: ComponentSlot, resources: BoundResource<PageMediaType>[]): DataRecord {
  const resource = resources[0];
  if (slot === 'font') {
    return resource ? { fontId: resource.reference.resourceId, fontFamily: resource.fontFamily } : { fontId: '' };
  }
  if (slot === 'carousel') return { dataset: resources.map(item => item.url) };
  if (slot === 'water-diagrams') return { diagramUrls: resources.map(item => item.url) };
  if (slot === 'station-monitor-icons') return { iconUrls: resources.map(item => item.url) };
  return { [optionField[slot]]: resource?.url ?? '', ...(slot === 'video' && resource ? { videoType: 'file' } : {}) };
}

function write(document: DataRecord, component: DataRecord | undefined, { slot, resources }: PageMediaChange) {
  if (slot === 'background') {
    const url = resources[0]?.url;
    const config = { ...record(document.editCanvasConfig), selectColor: !url };
    if (url) Object.assign(config, { backgroundImage: url });
    else Reflect.deleteProperty(config, 'backgroundImage');
    document.editCanvasConfig = config;
    return;
  }
  component!.option = { ...record(component!.option), ...componentPatch(slot, resources) };
}

export function planPageMediaChange(document: DataRecord, binding: Binding, layer: Layer | undefined, media?: PageMediaBindings) {
  const { slot } = binding;
  if (slot !== 'background' && (!layer || !pageMediaSlots(layer.type).includes(slot) || !supported(layer, slot))) {
    throw cliError(422, 'PAGE_MEDIA_TARGET_UNAVAILABLE', '所选图层不支持此媒体槽位，或已由数据或变量绑定驱动', { componentId: layer?.id, slot });
  }
  const resources = pageMediaReferences(binding).map(({ type, reference }) => {
    const asset = media?.get(fixedResourceKey(type, reference));
    if (!asset) throw new Error('Missing authorized page media resource');
    return asset;
  });
  const config = record(document.editCanvasConfig), option = record(layer?.component.option);
  const previous = slot === 'background' ? pageBackgroundMedia(document) : componentSources(option, slot);
  const url = resources[0]?.url;
  if (slot === 'background' && (url ? config.backgroundImage === url && config.selectColor === false :
    !config.backgroundImage && config.selectColor !== false)) return;
  if (slot !== 'background' && Object.entries(componentPatch(slot, resources)).every(([key, value]) =>
    isDeepStrictEqual(option[key] ?? (slot === 'carousel' ? [] : ''), value))) return;
  const step: PageMediaChange = {
    kind: 'page-media', id: layer?.id ?? 'canvas', slot, resources, previousHash: projectRequestHash(document), previous, next: previous,
  };
  write(document, layer?.component, step);
  step.next = slot === 'background' ? pageBackgroundMedia(document) : componentSources(record(layer!.component.option), slot);
  return step;
}

export function applyPageMediaChange(document: DataRecord, component: DataRecord | undefined, change: PageMediaChange) {
  if (projectRequestHash(document) !== change.previousHash || change.slot !== 'background' && !component) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '媒体槽位或图层引用已变化，请重新预检');
  }
  write(document, component, change);
}
