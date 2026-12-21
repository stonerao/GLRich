import { w3dBackgroundTransparent, w3dGradientDefaults, w3dSceneDefaults, w3dSceneStorageKey } from '@w3d/contracts';
import type { CliSceneSettingsPatch } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { fixedResourceKey, type BoundSceneBackground } from './assets';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const defaults = w3dSceneDefaults;
const lightTypes = ['ambient', 'directional'] as const;
type LightType = typeof lightTypes[number];

export type SceneSettingsStep = {
  kind: 'settings'; key: ReturnType<typeof w3dSceneStorageKey>; config: DataRecord; background?: BoundSceneBackground;
};
export type SceneSettingsDiff = {
  changedSections: string[]; previous: ReturnType<typeof readSceneSettings>; next: ReturnType<typeof readSceneSettings>;
};
export type SceneBackgroundBindings = ReadonlyMap<string, BoundSceneBackground>;

function number(value: unknown, fallback: number) {
  const numeric = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof numeric === 'number' && Number.isFinite(numeric) ? numeric : fallback;
}

function color(value: unknown, fallback: string) {
  return typeof value === 'string' && /^(?:#[a-fA-F0-9]{3,8}|[A-Za-z]+|(?:rgb|hsl)a?\([0-9.% ,+-]+\))$/.test(value) &&
    value.length <= 64 ? value : fallback;
}

function scalarSettings<T extends Record<string, string | number | boolean>>(base: T, input: unknown): T {
  const source = record(input);
  return Object.fromEntries(Object.entries(base).map(([key, fallback]) => {
    const value = source[key];
    if (typeof fallback === 'number') return [key, number(value, fallback)];
    if (typeof fallback === 'boolean') return [key, typeof value === 'boolean' ? value : fallback];
    return [key, typeof value === 'string' && value.length <= 64 ? value : fallback];
  })) as T;
}

function readBackground(value: unknown) {
  const background = record(value);
  if (w3dBackgroundTransparent(background)) return { type: 'transparent' };
  if (background.type === 'gradient') {
    return {
      type: 'gradient',
      gradientTop: color(background.gradientTop, w3dGradientDefaults.gradientTop),
      gradientBottom: color(background.gradientBottom, w3dGradientDefaults.gradientBottom),
    };
  }
  if (background.type === 'image' || background.type === 'hdr') {
    const url = background[background.type === 'image' ? 'imageUrl' : 'hdrUrl'];
    const fixed = typeof url === 'string' && /^\/w3d-api\/resources\/([A-Za-z0-9_-]+)\/versions\/([A-Za-z0-9_-]+)\/file$/.exec(url);
    return {
      type: background.type,
      source: fixed ? 'resource' : typeof url === 'string' && url ? 'legacy' : 'missing',
      ...(fixed ? { resourceId: fixed[1], version: fixed[2] } : {}),
    };
  }
  return { type: 'color', color: color(background.color, defaults.background.color) };
}

function lightSettings(type: LightType, original: unknown, fromList: boolean) {
  const source = record(original);
  const fallback = defaults.lighting[type];
  const shared = {
    type, color: color(source.color, fallback.color), enabled: source.enabled !== false,
    intensity: number(source.intensity, fromList ? (type === 'ambient' ? .5 : 1) : fallback.intensity),
  };
  if (type === 'ambient') return shared;
  const position = Array.isArray(source.position) ? source.position : [record(source.position).x, record(source.position).y, record(source.position).z];
  const fallbackPosition = fromList ? [100, 100, 100] : defaults.lighting.directional.position;
  return { ...shared, position: fallbackPosition.map((value, index) => number(position[index], value)),
    castShadow: source.castShadow === true || !fromList && !Object.hasOwn(source, 'castShadow') };
}

function readLighting(value: unknown) {
  if (Array.isArray(value)) {
    const lights = value.flatMap((item, index) => {
      const type = record(item).type;
      return type === 'ambient' || type === 'directional' ? [{ index, ...lightSettings(type, item, true) }] : [];
    });
    return { storage: 'list', lights: lights.slice(0, 100), total: lights.length };
  }
  const raw = record(value);
  return { storage: 'named', lights: lightTypes.map(type => lightSettings(type, raw[type], false)), total: lightTypes.length };
}

export function readSceneSettings(document: DataRecord) {
  const scene = record(document[w3dSceneStorageKey(document)]);
  const sourceRenderer = record(scene.renderer), renderer = scalarSettings(defaults.renderer, sourceRenderer);
  const helpers = record(scene.helpers), grid = record(helpers.grid);
  const loading = scalarSettings(defaults.loading, scene.loading);
  return {
    background: readBackground(scene.background),
    renderer: {
      antialias: renderer.antialias, alpha: renderer.alpha,
      shadowEnabled: !Object.hasOwn(sourceRenderer, 'shadowEnabled') || sourceRenderer.shadowEnabled === true,
      outputColorSpace: renderer.outputColorSpace === 'linear' || renderer.outputColorSpace === 'srgb-linear' ? 'linear' : 'srgb',
    },
    controls: scalarSettings(defaults.controls, scene.controls),
    helpers: {
      grid: { ...scalarSettings(defaults.helpers.grid, grid), color: color(grid.color, defaults.helpers.grid.color) },
      axes: scalarSettings(defaults.helpers.axes, helpers.axes),
    },
    lighting: readLighting(scene.lighting),
    loading: { ...loading, effect: ['spinner', 'dots', 'pulse'].includes(loading.effect) ? loading.effect : defaults.loading.effect },
    performance: { maxFPS: number(record(scene.performance).maxFPS, defaults.performance.maxFPS) },
  };
}

function controlPatch(value: unknown, patch: NonNullable<CliSceneSettingsPatch['controls']>) {
  const config = { ...record(value), ...patch };
  const resolved = scalarSettings(defaults.controls, config);
  const ranges = [
    ['minDistance', 'maxDistance'], ['minPolarAngle', 'maxPolarAngle'],
  ] as const;
  for (const [min, max] of ranges) {
    if ((Object.hasOwn(patch, min) || Object.hasOwn(patch, max)) && resolved[min] > resolved[max]) {
      throw cliError(422, 'SCENE_CONTROL_RANGE_INVALID', '场景控制器最小值不能大于最大值', { min, max, minimum: resolved[min], maximum: resolved[max] });
    }
  }
  return config;
}

function setLighting(value: unknown, patch: NonNullable<CliSceneSettingsPatch['lighting']>) {
  const list = Array.isArray(value) ? [...value] : undefined;
  const named = { ...record(value) };
  for (const type of lightTypes) {
    const fields = patch[type];
    if (!fields || !Object.keys(fields).length) continue;
    if (!list) {
      named[type] = { ...record(named[type]), ...fields };
      continue;
    }
    const matches = list.flatMap((item, index) => record(item).type === type ? [index] : []);
    if (matches.length > 1) {
      throw cliError(409, 'TARGET_AMBIGUOUS', '场景中有多个同类型灯光，请在编辑器中选择具体实例', { type, indexes: matches.slice(0, 50), count: matches.length });
    }
    if (matches.length) list[matches[0]] = { ...record(list[matches[0]]), ...fields };
    else list.push({ type, ...defaults.lighting[type], ...fields });
  }
  return list ?? named;
}

export function planSceneSettings(document: DataRecord, patch: CliSceneSettingsPatch, resources?: SceneBackgroundBindings) {
  const key = w3dSceneStorageKey(document), current = record(document[key]);
  const config = { ...current };
  let background: BoundSceneBackground | undefined;
  const { background: selected, renderer, controls, helpers, loading, performance, lighting } = patch;
  if (selected) {
    const next: DataRecord = { ...record(current.background), type: selected.type };
    delete next.transparent;
    delete next.imageUrl;
    delete next.hdrUrl;
    if ('resource' in selected) {
      background = resources?.get(fixedResourceKey(selected.type, selected.resource));
      if (!background) throw new Error('Missing authorized background resource');
      next[selected.type === 'image' ? 'imageUrl' : 'hdrUrl'] = background.url;
    } else if (selected.type !== 'transparent') Object.assign(next, selected);
    config.background = next;
  }
  const transparent = w3dBackgroundTransparent(record(config.background));
  if (transparent && renderer?.alpha === false) {
    throw cliError(422, 'SCENE_BACKGROUND_ALPHA_REQUIRED', '透明背景需要启用渲染器透明通道');
  }
  if ((renderer && Object.keys(renderer).length) || selected?.type === 'transparent') {
    config.renderer = { ...record(current.renderer), ...renderer, ...(selected?.type === 'transparent' ? { alpha: true } : {}) };
  }
  if (controls && Object.keys(controls).length) config.controls = controlPatch(current.controls, controls);
  if (helpers) {
    const next = { ...record(current.helpers) };
    for (const type of ['grid', 'axes'] as const) {
      const fields = helpers[type];
      if (fields && Object.keys(fields).length) next[type] = { ...record(next[type]), ...fields };
    }
    if (!isDeepStrictEqual(record(current.helpers), next)) config.helpers = next;
  }
  if (lighting && Object.values(lighting).some(fields => Object.keys(fields).length)) config.lighting = setLighting(current.lighting, lighting);
  if (loading && Object.keys(loading).length) config.loading = { ...record(current.loading), ...loading };
  if (performance) config.performance = { ...record(current.performance), ...performance };
  const changedSections = Object.keys(config).filter(key => !isDeepStrictEqual(current[key], config[key]));
  if (!changedSections.length) return;
  const step: SceneSettingsStep = { kind: 'settings', key, config, ...(background ? { background } : {}) };
  const difference: SceneSettingsDiff = {
    changedSections, previous: readSceneSettings(document), next: readSceneSettings({ ...document, [key]: config }),
  };
  return { step, difference };
}
