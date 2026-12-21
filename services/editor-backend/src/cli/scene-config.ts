import { scaleValue, vector3 } from '@w3d/contracts';
import { cliMeshMaterialSchema, cliMeshTypeSchema, type CliScenePatch } from '@w3d/contracts/schemas';
import { isDeepStrictEqual } from 'node:util';
import { w3dComponentDefaults } from '../ai/w3d/catalog';
import { cliError } from './protocol';
import { applyModelSettings, readModelSettings } from './scene-model-settings';

type DataRecord = Record<string, unknown>;
type GeometryType = (typeof cliMeshTypeSchema.options)[number];
type GeometryField = Exclude<keyof NonNullable<CliScenePatch['geometry']>, 'type'>;
export const sceneTransformFields = ['position', 'rotation', 'scale'] as const;
type TransformField = (typeof sceneTransformFields)[number];

const polyhedron: readonly GeometryField[] = ['radius', 'detail'];
const geometryFields: Record<GeometryType, readonly GeometryField[]> = {
  Box: ['width', 'height', 'depth', 'widthSegments', 'heightSegments', 'depthSegments'],
  Plane: ['width', 'height', 'widthSegments', 'heightSegments'],
  Circle: ['radius', 'radialSegments'],
  Sphere: ['radius', 'widthSegments', 'heightSegments'],
  Cylinder: ['radiusTop', 'radiusBottom', 'height', 'radialSegments', 'heightSegments', 'openEnded'],
  Cone: ['radius', 'height', 'radialSegments', 'heightSegments', 'openEnded'],
  Torus: ['radius', 'tube', 'radialSegments', 'tubularSegments', 'arc'],
  Ring: ['innerRadius', 'outerRadius', 'thetaSegments', 'phiSegments'],
  TorusKnot: ['radius', 'tube', 'tubularSegments', 'radialSegments', 'p', 'q'],
  Capsule: ['radius', 'length', 'capSegments', 'radialSegments'],
  Dodecahedron: polyhedron, Icosahedron: polyhedron, Octahedron: polyhedron, Tetrahedron: polyhedron,
};
const materialFields = Object.keys(cliMeshMaterialSchema.shape);
const shadowFields = ['castShadow', 'receiveShadow'] as const;
const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const isVector = (value: unknown): value is number[] => Array.isArray(value) && value.length === 3 && value.every(item => Number.isFinite(item));
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function acceptsTransform(defaults: DataRecord, field: TransformField) {
  return isVector(defaults[field]) || field === 'scale' && positive(defaults.scale);
}

function normalizedScale(value: unknown, fallback: unknown, uniform: boolean) {
  const normalized = scaleValue(value ?? fallback, fallback);
  return uniform && Array.isArray(normalized) ? normalized[0] : normalized;
}

function readTransforms(config: DataRecord, defaults: DataRecord) {
  const writableTransforms = sceneTransformFields.filter(field => acceptsTransform(defaults, field));
  const transform = Object.fromEntries(sceneTransformFields.flatMap(field => {
    if (!writableTransforms.includes(field)) {
      const value = config[field];
      return isVector(value) || field === 'scale' && positive(value) ? [[field, value]] : [];
    }
    if (field === 'scale') return [[field, normalizedScale(config.scale, defaults.scale, positive(defaults.scale))]];
    return [[field, vector3(config[field] ?? defaults[field], isVector(defaults[field]) ? defaults[field] : undefined)]];
  }));
  return {
    transform, writableTransforms,
    ...(writableTransforms.includes('scale') ? { scaleMode: positive(defaults.scale) ? 'uniform' as const : 'axes' as const } : {}),
  };
}

function shapeOf(config: DataRecord, defaults: DataRecord) {
  return cliMeshTypeSchema.safeParse(config.type ?? defaults.type);
}

export function sceneConfigSummary(type: string, config: DataRecord) {
  const defaults = record(w3dComponentDefaults(type));
  const transforms = readTransforms(config, defaults);
  if (type === 'ModelLoader') return { ...transforms, modelSettings: readModelSettings(config, defaults) };
  if (type === 'InstancedModel') return {
    ...transforms,
    stationFacilities: { ...record(defaults.stationFacilities), ...record(config.stationFacilities) },
  };
  if (type === 'FireDrill') return {
    ...transforms,
    stationAppearance: {
      bakedLighting: config.bakedLighting ?? defaults.bakedLighting,
      reflectionStrength: config.reflectionStrength ?? defaults.reflectionStrength,
      ambientOcclusion: config.ambientOcclusion ?? defaults.ambientOcclusion,
      renderQuality: config.renderQuality ?? defaults.renderQuality,
    },
  };
  if (type !== 'Mesh') return transforms;
  const shape = shapeOf(config, defaults);
  const shader = config.materialType === 'shader';
  const values = { ...record(defaults.material), ...record(config.material) };
  return {
    ...transforms,
    geometry: shape.success
      ? { type: shape.data, ...Object.fromEntries(geometryFields[shape.data].map(field => [field, config[field] ?? defaults[field]])) }
      : { type: typeof config.type === 'string' ? config.type : null },
    geometryFields: shape.success ? [...geometryFields[shape.data]] : [],
    materialType: shader ? 'shader' : 'standard',
    ...(shader ? {} : { material: Object.fromEntries(materialFields.map(field => [field, values[field]])) }),
    castShadow: config.castShadow ?? defaults.castShadow,
    receiveShadow: config.receiveShadow ?? defaults.receiveShadow,
  };
}

function applyTransform(type: string, config: DataRecord, patch: CliScenePatch, defaults: DataRecord) {
  for (const field of sceneTransformFields) {
    const value = patch[field];
    if (value === undefined) continue;
    if (!acceptsTransform(defaults, field)) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该组件不支持此变换', { type, field });
    const current = config[field] ?? defaults[field];
    let next: number | number[];
    if (field !== 'scale') {
      next = vector3(value, vector3(current, vector3(defaults[field])));
    } else {
      const uniform = positive(defaults.scale);
      if (uniform && typeof value === 'object' &&
          (!isVector(value) || !value.every(axis => axis === value[0]))) {
        throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该组件只支持统一缩放，请提供统一倍率', { type, field });
      }
      const base = normalizedScale(current, defaults.scale, uniform);
      const axes = typeof base === 'number' ? [base, base, base] : base;
      next = typeof value === 'number' ? value : vector3(value, axes);
      if (!(Array.isArray(next) ? next.every(positive) : positive(next))) {
        throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '缩放值必须大于零', { type, field });
      }
      if (uniform && Array.isArray(next)) next = next[0];
      if (!uniform && type !== 'Mesh' && typeof next === 'number') next = [next, next, next];
    }
    if (!isDeepStrictEqual(current, next)) config[field] = next;
  }
}

function applyGeometry(config: DataRecord, defaults: DataRecord, patch: NonNullable<CliScenePatch['geometry']>) {
  const selected = patch.type === undefined ? shapeOf(config, defaults) : cliMeshTypeSchema.safeParse(patch.type);
  if (!selected.success) throw cliError(422, 'SCENE_GEOMETRY_INVALID', '请先为基础几何体指定支持的类型');
  const { type, ...fields } = patch;
  const unsupported = Object.keys(fields).filter(field => !geometryFields[selected.data].includes(field as GeometryField));
  if (unsupported.length) {
    throw cliError(422, 'SCENE_GEOMETRY_INVALID', '参数不适用于当前几何体', { shape: selected.data, fields: unsupported });
  }
  const next = { ...defaults, ...config, ...fields };
  const invalidSphere = selected.data === 'Sphere' &&
    ((fields.widthSegments ?? 3) < 3 || (fields.heightSegments ?? 2) < 2);
  if (selected.data === 'Ring' && Number(next.innerRadius) >= Number(next.outerRadius) ||
      selected.data === 'Cylinder' && Number(next.radiusTop) === 0 && Number(next.radiusBottom) === 0 ||
      invalidSphere) {
    throw cliError(422, 'SCENE_GEOMETRY_INVALID', '当前几何体的尺寸或分段组合无效', { shape: selected.data });
  }
  if (type !== undefined && type !== (config.type ?? defaults.type)) config.type = type;
  for (const [field, value] of Object.entries(fields)) {
    if (!isDeepStrictEqual(value, config[field] ?? defaults[field])) config[field] = value;
  }
}

export function applySceneComponentConfig(type: string, config: DataRecord, patch: CliScenePatch) {
  const defaults = record(w3dComponentDefaults(type));
  applyTransform(type, config, patch, defaults);
  const { geometry, material, castShadow, receiveShadow, modelSettings, stationAppearance, stationFacilities } = patch;
  if (modelSettings) {
    if (type !== 'ModelLoader') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '模型配置适用于 ModelLoader');
    applyModelSettings(config, defaults, modelSettings);
  }
  if (stationAppearance) {
    if (type !== 'FireDrill') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '站内光照与反射配置适用于消防演练组件');
    Object.assign(config, stationAppearance);
  }
  if (stationFacilities) {
    if (type !== 'InstancedModel') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '站内设施预设适用于实例化模型');
    const current = { ...record(defaults.stationFacilities), ...record(config.stationFacilities) };
    const next = { ...current, ...stationFacilities };
    if (!isDeepStrictEqual(current, next)) config.stationFacilities = next;
  }
  if (!geometry && !material && castShadow === undefined && receiveShadow === undefined) return;
  if (type !== 'Mesh') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '几何体与标准材质参数适用于 Mesh');
  if (geometry) applyGeometry(config, defaults, geometry);
  if (material) {
    if (config.materialType === 'shader') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '此几何体使用着色器材质');
    const current = record(config.material), base = record(defaults.material);
    const changes = Object.entries(material).filter(([field, value]) => !isDeepStrictEqual(value, current[field] ?? base[field]));
    if (changes.length) config.material = { ...current, ...Object.fromEntries(changes) };
  }
  for (const field of shadowFields) {
    const value = patch[field];
    if (value !== undefined && value !== (config[field] ?? defaults[field])) config[field] = value;
  }
}
