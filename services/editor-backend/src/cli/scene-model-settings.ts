import { isDeepStrictEqual } from 'node:util';
import { cliModelSettingsSchema, type CliModelSettings } from '@w3d/contracts/schemas';
import { optionRecord as record, readOptionFields } from './display-fields';
import { cliError } from './protocol';

type Config = Record<string, unknown>;
type Governance = NonNullable<CliModelSettings['largeScene']>;

const governanceSections = ['organization', 'distanceCulling', 'lod', 'streaming', 'thresholds'] as const;
const governanceFields = cliModelSettingsSchema.shape.largeScene.unwrap().shape;

export function readModelSettings(config: Config, defaults: Config) {
  const { largeScene: _largeScene, materialMode: _materialMode, performanceMode: _performanceMode, ...fields } = cliModelSettingsSchema.shape;
  const values = { ...defaults, ...config };
  const governance = record(config.largeScene);
  const baseline = record(defaults.largeScene);
  const performance = values.performanceMode;
  const level = typeof performance === 'string' ? performance.trim().toLowerCase() : performance;
  const performanceLevel = level === 'safe' ? 'safe' : level === false || level == null || level === 'off' ? 'off' : 'aggressive';
  const targetSize = typeof values.targetSize === 'number' || typeof values.targetSize === 'string' ? Number(values.targetSize) : NaN;

  return {
    ...readOptionFields(fields, values),
    sizeMode: values.sizeMode === 'fit' ? 'fit' : 'scale',
    targetSize: Number.isFinite(targetSize) && targetSize > 0 ? targetSize : defaults.targetSize,
    materialMode: values.replaceMaterial === 'MeshBasicMaterial' ? 'baked-basic' : values.replaceMaterial ? 'legacy' : 'original',
    performanceMode: performanceLevel !== 'off',
    performanceLevel,
    largeScene: {
      enabled: Boolean(governance.enabled ?? baseline.enabled),
      ...Object.fromEntries(governanceSections.map(section => [section, readOptionFields(governanceFields[section].unwrap().shape, {
        ...record(baseline[section]), ...record(governance[section]),
      })])),
    },
  };
}

function applyFields(config: Config, defaults: Config, patch: Config) {
  for (const [field, value] of Object.entries(patch)) {
    if (!isDeepStrictEqual(value, config[field] ?? defaults[field])) config[field] = value;
  }
}

function applyGovernance(config: Config, defaults: Config, patch: Governance) {
  const { enabled, ...sections } = patch;
  const next: Config = { ...config };
  if (enabled !== undefined) applyFields(next, defaults, { enabled });
  for (const section of governanceSections) {
    const fields = sections[section];
    if (!fields) continue;
    const current = record(config[section]);
    const updated = { ...current };
    applyFields(updated, record(defaults[section]), fields);
    if (!isDeepStrictEqual(updated, current)) next[section] = updated;
  }
  return next;
}

export function applyModelSettings(config: Config, defaults: Config, settings: CliModelSettings) {
  const { largeScene, materialMode, ...fields } = settings;
  if (materialMode === 'baked-basic' && record(config.surfaceProfile ?? defaults.surfaceProfile).enabled) {
    throw cliError(422, 'MODEL_MATERIAL_MODE_CONFLICT', '工业表面策略启用时不能整体替换模型材质');
  }
  applyFields(config, defaults, { ...fields, ...(materialMode === undefined ? {} : { replaceMaterial: materialMode === 'original' ? '' : 'MeshBasicMaterial' }) });
  if (!largeScene) return;
  const current = record(config.largeScene);
  const next = applyGovernance(current, record(defaults.largeScene), largeScene);
  if (!isDeepStrictEqual(next, current)) config.largeScene = next;
}
