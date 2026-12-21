import type { CliModelReference, CliSceneOperation, CliScenePatch } from '@w3d/contracts/schemas';
import { availableW3DComponentName, copyW3DComponent } from '@w3d/contracts';
import { bindingFields, type SceneVariableProperty } from '@w3d/variables';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { w3dComponentCopyPolicy, w3dComponentDefaults } from '../ai/w3d/catalog';
import { projectRequestHash } from '../projects/project-creation-requests';
import { readStandaloneScene } from '../public-share/scene-data';
import type { BoundModel } from './assets';
import { sceneDataAccessConfig, type DataAccessBindings, type DataAccessReference } from './data-access';
import { cliError } from './protocol';
import { isSceneCameraOperation, planSceneCamera, type SceneCameraAliases, type SceneCameraDiff, type SceneCameraStep } from './scene-camera';
import { applySceneComponentConfig, sceneConfigSummary, sceneTransformFields } from './scene-config';
import { planSceneEvent, type SceneEventDiff, type SceneEventStep } from './scene-events';
import { newSceneLabels, planSceneLabels, sceneLabelDiffs, sceneLabelRows } from './scene-labels';
import { assertSceneRemovalReferences, sceneRemovalTarget, type SceneRemovalTarget } from './scene-references';
import { planSceneSettings, type SceneBackgroundBindings, type SceneSettingsDiff, type SceneSettingsStep } from './scene-settings';
import { assertSceneTourRoute, planSceneTour, sceneTourSummary } from './scene-tour';
import {
  applySceneVariable, planSceneVariable, resolveSceneBinding,
  type SceneVariableContext, type SceneVariableDiff, type SceneVariableStep,
} from './scene-variables';

type DataRecord = Record<string, unknown>;
export type SceneComponent = DataRecord & { id: string; type: string };
type DataAccessSource = ReturnType<typeof sceneDataAccessConfig> & { id: string };
type SceneStep =
  | { kind: 'add'; component: SceneComponent; ref?: string; model?: BoundModel; copiedFrom?: string }
  | { kind: 'remove'; target: SceneRemovalTarget }
  | { kind: 'set-locked'; id: string; locked: boolean }
  | { kind: 'bind'; id: string; model: BoundModel }
  | { kind: 'variable-binding'; id: string; property: SceneVariableProperty; name: string | null }
  | SceneVariableStep
  | SceneEventStep
  | SceneCameraStep
  | SceneSettingsStep
  | { kind: 'tour'; id: string; config: DataRecord }
  | { kind: 'labels'; id: string; labels: unknown[] }
  | { kind: 'data-access'; id: string; source: DataAccessSource; dataAccess: DataAccessReference }
  | { kind: 'data-access-unbind'; id: string; bindingId: string }
  | { kind: 'update'; id: string; patch: CliScenePatch };
type SceneDiff = {
  id: string;
  type: string;
  ref?: string;
  copiedFrom?: string;
  previous?: ReturnType<typeof sceneComponentSummary>;
  next: ReturnType<typeof sceneComponentSummary> | null;
  dataAccessChanged?: true;
  variableReferencesChanged?: true;
  eventsChanged?: true;
  labels?: ReturnType<typeof sceneLabelDiffs>;
};
export type SceneChange = {
  kind: 'scene'; id: string; beforeHash: string; parentVariablesHash?: string;
  steps: SceneStep[]; differences: SceneDiff[]; variables?: SceneVariableDiff[]; events?: SceneEventDiff[]; cameras?: SceneCameraDiff[];
  settings?: SceneSettingsDiff[];
};

export function sceneRemovals(change: SceneChange) {
  return change.steps.flatMap(step => step.kind === 'remove' ? [step.target] : []);
}

export type ModelBindings = ReadonlyMap<string, BoundModel>;

const dataProperties = new Map([
  ['Mesh', ['material.color', 'material.opacity']],
  ['AreaBlock', ['globalConfig.color', 'globalConfig.opacity']],
]);

function bindableProperties(type: string) {
  return w3dComponentDefaults(type) ? ['visible', 'previewVisible', ...(dataProperties.get(type) ?? [])] : [];
}

export function modelReferenceKey({ id, version, sha256, scope }: CliModelReference) {
  return [scope ?? 'project', id, version, sha256].join('/');
}

function record(value: unknown): DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
}

function dataSources(component: SceneComponent): DataRecord[] {
  const { sources } = record(component.dataBinding);
  return Array.isArray(sources) ? sources.map(record) : [];
}

function sourceProperties(source: DataRecord) {
  return Array.isArray(source.bindProperties) && source.bindProperties.length
    ? source.bindProperties : [source.bindProperty];
}

function invalidScene() {
  return cliError(409, 'SCENE_DOCUMENT_INVALID', '三维场景结构无法安全编辑');
}

export function standaloneScene(config: DataRecord) {
  // 与三维编辑器的读取优先级一致，同时保留仅含 sceneConfig 的早期存档。
  const document = [config.w3dProjectData, config.projectData, config].map(record).find((value) =>
    ['scene', 'components', 'variables', 'sharedVariables', 'alarmRules'].some((field) => Object.hasOwn(value, field))) ??
    readStandaloneScene('3d', config);
  if (document === config) return { document, save: (scene: DataRecord) => scene };
  if (!document && [config.w3dProjectData, config.projectData].some((value) =>
    value != null && !isDeepStrictEqual(value, {}))) {
    throw invalidScene();
  }
  const field = document && document === config.projectData ? 'projectData' : 'w3dProjectData';
  return { document: document ?? {}, save: (scene: DataRecord) => ({ ...config, [field]: scene }) };
}

export function sceneComponents(document: DataRecord): SceneComponent[] {
  if (!Object.hasOwn(document, 'components')) return [];
  if (!Array.isArray(document.components)) throw invalidScene();
  const ids = new Set<string>();
  return document.components.map((item: unknown) => {
    const component = record(item);
    const { id, type } = component;
    if (typeof id !== 'string' || !id || ids.has(id) || typeof type !== 'string' || !type) throw invalidScene();
    ids.add(id);
    return { ...component, id, type };
  });
}

export function runtimeSceneComponentSummary(component: SceneComponent) {
  return { id: component.id, name: componentName(component), type: component.type, previewVisible: component.previewVisible !== false };
}

function variableProperties(writableTransforms: readonly string[]) {
  return (Object.keys(bindingFields) as SceneVariableProperty[])
    .filter(field => !(sceneTransformFields as readonly string[]).includes(field) || writableTransforms.includes(field));
}

export function sceneComponentSummary(component: SceneComponent) {
  const { id, type, visible, previewVisible, locked } = component;
  const copyPolicy = w3dComponentCopyPolicy(type);
  const config = record(component.config);
  const configuration = sceneConfigSummary(type, config);
  const variableBindings = Object.entries(record(component.variableBindings))
    .flatMap(([property, name]) => typeof name === 'string' ? [{ property, name }] : []);
  const model = type === 'ModelLoader' && typeof config.url === 'string'
    ? /^\/models\/([A-Za-z0-9_-]+)\/versions\/([A-Za-z0-9_-]+)\/[^?#]+$/.exec(config.url)
    : null;
  const dataBindings = dataSources(component).flatMap((source) => {
    if (source.mode !== 'data-access' || typeof source.accessId !== 'string' || typeof source.id !== 'string') return [];
    return [{
      id: source.id, accessId: source.accessId, name: source.accessName,
      properties: sourceProperties(source), path: source.dataPath,
      enabled: record(component.dataBinding).enabled === true && source.enabled !== false,
      runOnLoad: source.runOnLoad === true,
    }];
  });
  return {
    id, type, name: componentName(component),
    visible: visible !== false, previewVisible: previewVisible !== false,
    locked: locked === true, ...configuration, canDuplicate: copyPolicy.canAdd,
    ...(type === 'CameraTour' ? { tour: sceneTourSummary(config) } : {}),
    ...(type === 'Label3D' ? { labelCount: sceneLabelRows(config).length } : {}),
    ...(copyPolicy.reason ? { duplicateUnavailableReason: copyPolicy.reason } : {}),
    dataBindableProperties: locked === true ? [] : bindableProperties(type),
    variableBindableProperties: locked === true ? [] : variableProperties(configuration.writableTransforms),
    ...(variableBindings.length ? { variableBindings } : {}),
    ...(dataBindings.length ? { dataBindings } : {}),
    ...(model ? {
      model: { id: model[1], version: model[2], format: typeof config.format === 'string' && ['glb', 'gltf', 'fbx'].includes(config.format) ? config.format : null },
    } : {}),
  };
}

function componentName({ type, name }: SceneComponent) {
  return typeof name === 'string' ? name : type;
}

function assertNameAvailable(components: SceneComponent[], name: string, id?: string) {
  if (components.some((component) => component.id !== id && componentName(component) === name)) {
    throw cliError(409, 'SCENE_COMPONENT_NAME_CONFLICT', '三维组件名称已存在');
  }
}

function assertCopyAvailable(type: string) {
  const capability = w3dComponentCopyPolicy(type);
  if (!capability.canAdd) {
    throw cliError(409, 'SCENE_COMPONENT_DUPLICATE_UNAVAILABLE', '该三维组件不可复制', { type, reason: capability.reason });
  }
}

function editableComponent(components: SceneComponent[], id: string, allowLocked = false) {
  const index = components.findIndex((item) => item.id === id);
  const component = components[index];
  if (!component) throw cliError(404, 'RESOURCE_NOT_FOUND', '三维场景内找不到目标组件');
  if (!allowLocked && component.locked === true) throw cliError(409, 'COMPONENT_LOCKED', '目标三维组件已锁定', { componentId: id });
  return { component, index };
}

function setComponentLocked(components: SceneComponent[], id: string, locked: boolean) {
  const { component, index } = editableComponent(components, id, true);
  if ((component.locked === true) === locked) return false;
  components[index] = { ...component, locked };
  return true;
}

function duplicateComponent(source: SceneComponent, components: SceneComponent[], name?: string) {
  assertCopyAvailable(source.type);
  const eventIds = Array.isArray(source.events)
    ? source.events.flatMap(raw => {
      const { id } = record(raw);
      return id == null || !String(id) ? [] : [String(id)];
    })
    : [];
  if (new Set(eventIds).size !== eventIds.length) {
    throw cliError(409, 'SCENE_EVENT_ID_AMBIGUOUS', '源组件含有重复的事件标识，需先调整事件', { componentId: source.id });
  }
  const sourceName = componentName(source);
  const copyName = name ?? availableW3DComponentName(sourceName + '_copy', components.map(item => ({ id: item.id, name: componentName(item) })));
  assertNameAvailable(components, copyName);
  return copyW3DComponent({ ...source, name: sourceName, config: record(source.config) }, copyName);
}

function update(components: SceneComponent[], id: string, patch: CliScenePatch) {
  const { component, index } = editableComponent(components, id);
  const before = sceneComponentSummary(component);
  const next = { ...component };
  const config = { ...record(component.config) };
  if (patch.name !== undefined && patch.name !== before.name) {
    assertNameAvailable(components, patch.name, id);
    next.name = config.name = patch.name;
  }
  for (const field of ['visible', 'previewVisible'] as const) {
    if (patch[field] !== undefined && patch[field] !== before[field]) next[field] = patch[field];
  }
  applySceneComponentConfig(component.type, config, patch);
  if (!isDeepStrictEqual(config, record(component.config))) next.config = config;
  components[index] = next;
  return !isDeepStrictEqual(component, next);
}

type SceneAdd = Extract<CliSceneOperation, { op: 'scene.component.add' | 'scene.model.add' | 'scene.tour.add' | 'scene.label.add' }>;

function makeComponent(components: SceneComponent[], operation: SceneAdd, model?: BoundModel) {
  const types = { 'scene.model.add': 'ModelLoader', 'scene.tour.add': 'CameraTour', 'scene.label.add': 'Label3D' } as const;
  const type = operation.op === 'scene.component.add' ? operation.componentType : types[operation.op];
  const defaults = w3dComponentDefaults(type);
  if (!defaults || (type === 'CameraTour' || type === 'Label3D') && !w3dComponentCopyPolicy(type).canAdd) {
    throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '该三维组件未开放 CLI 添加');
  }
  if (type === 'FireDrill' && components.some(component => component.type === type)
    && !w3dComponentCopyPolicy(type).canAdd) {
    throw cliError(409, 'COMPONENT_TYPE_UNAVAILABLE', '场景已有该类型组件');
  }
  const names = new Set(components.map(componentName));
  const prefix = {
    Mesh: '基础几何体', ModelLoader: '模型加载器', CameraTour: '定点漫游', Label3D: '三维标签', FireDrill: '消防演练',
    InstancedModel: '实例化模型',
  }[type];
  let number = 1;
  while (names.has(prefix + number)) number++;
  const name = operation.name ?? prefix + number;
  assertNameAvailable(components, name);
  const config = structuredClone(record(defaults));
  if (operation.op === 'scene.component.add') applySceneComponentConfig(type, config, operation);
  if (operation.op === 'scene.model.add' && operation.modelSettings) applySceneComponentConfig(type, config, { modelSettings: operation.modelSettings });
  if (operation.op === 'scene.label.add') config.labels = newSceneLabels(operation.labels);
  if (model) Object.assign(config, { url: model.url, format: model.format });
  return {
    id: randomUUID(), type, name, config, visible: true, previewVisible: true, locked: false,
    events: [], variableBindings: {}, dataBinding: null, createdAt: Date.now(),
  };
}

function bind(components: SceneComponent[], id: string, { url, format }: BoundModel) {
  const { component, index } = editableComponent(components, id);
  if (component.type !== 'ModelLoader') {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '模型资源只支持绑定到 ModelLoader');
  }
  const config = record(component.config);
  if (config.url === url && config.format === format) return false;
  components[index] = { ...component, config: { ...config, url, format } };
  return true;
}

function applyDataSource(components: SceneComponent[], id: string, source: DataAccessSource) {
  const { component, index } = editableComponent(components, id);
  const binding = record(component.dataBinding);
  const sources: unknown[] = Array.isArray(binding.sources) ? binding.sources : [];
  components[index] = {
    ...component,
    dataBinding: {
      ...binding,
      enabled: true,
      sources: sources.some((item) => record(item).id === source.id)
        ? sources.map((item) => record(item).id === source.id ? source : item)
        : [...sources, source],
    },
  };
}

function removeDataAccess(components: SceneComponent[], id: string, bindingId: string) {
  const { component, index } = editableComponent(components, id);
  const binding = record(component.dataBinding);
  const sources: unknown[] = Array.isArray(binding.sources) ? binding.sources : [];
  const matches = sources.filter(source => record(source).id === bindingId);
  if (matches.length > 1) throw cliError(409, 'TARGET_AMBIGUOUS', '组件内有重复的三维绑定 ID', { bindingId });
  const selected = record(matches[0]);
  if (selected.mode !== 'data-access' || typeof selected.accessId !== 'string') {
    throw cliError(404, 'RESOURCE_NOT_FOUND', '该组件内找不到指定的数据接入绑定', { bindingId });
  }
  components[index] = { ...component, dataBinding: { ...binding, sources: sources.filter(source => source !== matches[0]) } };
}

function bindVariable(components: SceneComponent[], id: string, property: SceneVariableProperty, name: string | null) {
  const { component, index } = editableComponent(components, id);
  const bindings = { ...record(component.variableBindings) };
  if (name === null ? !Object.hasOwn(bindings, property) : bindings[property] === name) return false;
  if (name === null) delete bindings[property];
  else bindings[property] = name;
  components[index] = { ...component, variableBindings: bindings };
  return true;
}

export type SceneAliases = { components: Map<string, string>; variables: Map<string, string>; cameras: SceneCameraAliases };
export const createSceneAliases = (): SceneAliases => ({
  components: new Map(), variables: new Map(), cameras: { refs: new Map(), legacy: new Map() },
});

export function createScenePlanner(
  document: DataRecord, models?: ModelBindings, accesses?: DataAccessBindings,
  parent?: SceneVariableContext, { components: aliases, variables: variableAliases, cameras: cameraAliases } = createSceneAliases(),
  backgrounds?: SceneBackgroundBindings,
) {
  let working = { ...document, components: sceneComponents(document) };
  let { components } = working;
  const initial = new Map(components.map((component) => [component.id, component]));
  const refs = new Map<string, string>();
  const copies = new Map<string, string>();
  const steps: SceneStep[] = [];
  const variables: SceneVariableDiff[] = [];
  const events: SceneEventDiff[] = [];
  const cameras: SceneCameraDiff[] = [];
  const settings: SceneSettingsDiff[] = [];
  const toursToValidate = new Set<string>();
  const labelsChanged = new Set<string>();
  let parentVariablesHash: string | undefined;
  function trackParent() {
    if (parent) parentVariablesHash ??= projectRequestHash(parent.raw ?? null);
  }
  function getModel(reference: CliModelReference) {
    const model = models?.get(modelReferenceKey(reference));
    if (!model) throw new Error('Missing authorized model binding');
    return model;
  }
  function findComponent(target: Extract<CliSceneOperation, { target: unknown }>['target']) {
    const matches = 'name' in target ? components.filter((item) => componentName(item) === target.name) : [];
    if (matches.length > 1) {
      throw cliError(409, 'TARGET_AMBIGUOUS', '请从同名三维组件中选择目标', {
        candidates: matches.slice(0, 50).map((item) => ({ id: item.id, type: item.type, name: componentName(item) })),
        count: matches.length,
      });
    }
    const id = 'name' in target ? matches[0]?.id : 'id' in target ? target.id : aliases.get(target.ref);
    const component = components.find(item => item.id === id);
    if (!component) throw cliError(404, 'RESOURCE_NOT_FOUND', '三维场景内找不到目标组件');
    return component;
  }
  function addComponent(component: SceneComponent, ref?: string) {
    if (ref && aliases.has(ref)) throw cliError(400, 'INVALID_ARGUMENT', '场景批内引用名称重复');
    if (ref) {
      aliases.set(ref, component.id);
      refs.set(component.id, ref);
    }
    components.push(component);
  }
  return {
    add(operation: CliSceneOperation) {
      if (operation.op === 'scene.settings.update') {
        const planned = planSceneSettings(working, operation.patch, backgrounds);
        if (planned) {
          working = { ...working, [planned.step.key]: planned.step.config };
          steps.push(planned.step);
          settings.push(planned.difference);
        }
        return;
      }
      if (isSceneCameraOperation(operation)) {
        const planned = planSceneCamera(working, operation, cameraAliases);
        if (planned) {
          working = { ...working, ...planned.step.patch };
          steps.push(planned.step);
          cameras.push(planned.change);
        }
        return;
      }
      if (operation.op === 'scene.variable.add' || operation.op === 'scene.variable.update' ||
          operation.op === 'scene.variable.reset' || operation.op === 'scene.variable.remove') {
        const change = planSceneVariable(working, operation, variableAliases, parent?.raw);
        if (change) {
          trackParent();
          working = applySceneVariable(working, change.step, parent?.raw);
          components = working.components;
          steps.push(change.step);
          variables.push(change.difference);
        }
        return;
      }
      if (operation.op === 'scene.component.add' || operation.op === 'scene.model.add' ||
          operation.op === 'scene.tour.add' || operation.op === 'scene.label.add') {
        const { ref } = operation;
        const model = operation.op === 'scene.model.add' ? getModel(operation.model) : undefined;
        const component = makeComponent(components, operation, model);
        if (operation.op === 'scene.tour.add') {
          component.config = planSceneTour(working, record(component.config), operation.route, operation.options ?? {}, cameraAliases).config;
          toursToValidate.add(component.id);
        }
        if (operation.op === 'scene.label.add') labelsChanged.add(component.id);
        addComponent(component, ref);
        steps.push({ kind: 'add', component, ref, ...(model ? { model } : {}) });
        return;
      }
      const target = findComponent(operation.target);
      const { id } = target;
      if (operation.op === 'scene.component.set-locked') {
        if (setComponentLocked(components, id, operation.locked)) {
          steps.push({ kind: 'set-locked', id, locked: operation.locked });
        }
        return;
      }
      if (operation.op === 'scene.label.append' || operation.op === 'scene.label.update') {
        const { component, index } = editableComponent(components, id);
        if (component.type !== 'Label3D') throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '此操作需要三维标签组件');
        const config = record(component.config);
        const labels = planSceneLabels(config, operation);
        if (labels) {
          components[index] = { ...component, config: { ...config, labels } };
          steps.push({ kind: 'labels', id, labels });
          labelsChanged.add(id);
        }
        return;
      }
      if (operation.op === 'scene.tour.update') {
        const { component, index } = editableComponent(components, id);
        if (component.type !== 'CameraTour') throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '此操作需要定点漫游组件');
        const { route, ...options } = operation.patch;
        const { config, validateRoute } = planSceneTour(working, record(component.config), route, options, cameraAliases);
        if (validateRoute) toursToValidate.add(id);
        if (!isDeepStrictEqual(config, record(component.config))) {
          components[index] = { ...component, config };
          steps.push({ kind: 'tour', id, config });
        }
        return;
      }
      if (operation.op === 'scene.component.duplicate') {
        const { name, ref } = operation;
        const component = duplicateComponent(target, components, name);
        addComponent(component, ref);
        copies.set(component.id, id);
        steps.push({ kind: 'add', component, ref, copiedFrom: id });
        return;
      }
      if (operation.op === 'scene.component.remove') {
        const { index } = editableComponent(components, id);
        const removed = sceneRemovalTarget(target);
        const previous = initial.get(id);
        if (previous && previous !== target) {
          removed.aliases = [...new Set([...sceneRemovalTarget(previous).aliases, ...removed.aliases])];
        }
        components.splice(index, 1);
        steps.push({ kind: 'remove', target: removed });
        return;
      }
      if (operation.op === 'scene.event.upsert' || operation.op === 'scene.event.set-enabled' || operation.op === 'scene.event.remove') {
        const { component, index } = editableComponent(components, id);
        const change = planSceneEvent(component, operation, {
          component: findComponent,
          variable: selector => {
            trackParent();
            return resolveSceneBinding(working, selector, variableAliases, parent);
          },
        });
        if (change) {
          components[index] = { ...component, events: change.step.events };
          steps.push(change.step);
          events.push(change.difference);
        }
        return;
      }
      if (operation.op === 'scene.model.bind') {
        const model = getModel(operation.model);
        if (bind(components, id, model)) steps.push({ kind: 'bind', id, model });
      } else if (operation.op === 'scene.component.bind-variable') {
        const { component } = editableComponent(components, id);
        const { property, variable } = operation;
        const source = variable && resolveSceneBinding(working, variable, variableAliases, parent);
        if (source) {
          const supported = sceneComponentSummary(component);
          const allowed = property === 'scale' && supported.scaleMode === 'uniform' ? source.type === 'number'
            : bindingFields[property].types.includes(source.type);
          if (!supported.variableBindableProperties.includes(property) || !allowed) {
            throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '组件属性与变量类型不兼容', { property, type: source.type });
          }
          if (record(component.dataBinding).enabled === true && dataSources(component).some(
            item => item.enabled !== false && sourceProperties(item).includes(property),
          )) throw cliError(409, 'SCENE_BINDING_PROPERTY_IN_USE', '该属性已有启用的数据接入绑定', { property });
        }
        if (bindVariable(components, id, property, source?.name ?? null)) {
          trackParent();
          steps.push({ kind: 'variable-binding', id, property, name: source?.name ?? null });
        }
      } else if (operation.op === 'scene.component.unbind-data-access') {
        removeDataAccess(components, id, operation.bindingId);
        steps.push({ kind: 'data-access-unbind', id, bindingId: operation.bindingId });
      } else if (operation.op === 'scene.component.bind-data-access') {
        const { component } = editableComponent(components, id);
        const { property, dataAccess } = operation;
        if (!bindableProperties(component.type).includes(property)) {
          throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该三维组件不支持此 CLI 绑定属性', { property });
        }
        const access = accesses?.get(dataAccess.id);
        if (!access) throw new Error('Missing authorized data access');
        const current = dataSources(component);
        const matching = current.filter((source) => sourceProperties(source).includes(property));
        const [previous] = matching;
        if (previous && (matching.length > 1 || previous.mode !== 'data-access' ||
            previous.accessId !== access.id || typeof previous.id !== 'string' ||
            current.filter((source) => source.id === previous.id).length !== 1 ||
            sourceProperties(previous).length !== 1 ||
            previous.transformFn || record(previous.visualTransformConfig).enabled === true ||
            record(previous.methodBinding).enabled === true ||
            (Array.isArray(previous.methodBindings) && previous.methodBindings.some((method) => record(method).enabled === true)))) {
          throw cliError(409, 'SCENE_BINDING_PROPERTY_IN_USE', '该属性已有其他来源或自定义绑定');
        }
        if (record(component.dataBinding).enabled !== true && current.some((source) => source !== previous && source.enabled !== false)) {
          throw cliError(409, 'SCENE_BINDING_DISABLED', '启用绑定前请先确认其他已保存来源');
        }
        const source = { ...previous, id: typeof previous?.id === 'string' ? previous.id : randomUUID(), ...sceneDataAccessConfig(access, operation) };
        if (isDeepStrictEqual(previous, source) && record(component.dataBinding).enabled === true) return;
        applyDataSource(components, id, source);
        steps.push({ kind: 'data-access', id, source, dataAccess });
      } else if (update(components, id, operation.patch)) {
        steps.push({ kind: 'update', id, patch: operation.patch });
      }
    },
    change(id: string): SceneChange | undefined {
      for (const component of components) {
        if (toursToValidate.has(component.id)) assertSceneTourRoute(working, record(component.config));
      }
      const remaining = new Set(components.map(component => component.id));
      const removed = steps.flatMap(step => step.kind === 'remove' ? [step.target] : []);
      if (!parent) assertSceneRemovalReferences(working, components, removed);
      const differences = components.flatMap((component): SceneDiff[] => {
        const previous = initial.get(component.id);
        if (previous === component) return [];
        const next = sceneComponentSummary(component);
        const labels = labelsChanged.has(component.id)
          ? sceneLabelDiffs(sceneLabelRows(previous?.config), sceneLabelRows(component.config)) : [];
        const labelDiff = labels.length ? { labels } : {};
        if (!previous) return [{ id: component.id, type: component.type, ref: refs.get(component.id), copiedFrom: copies.get(component.id), next, ...labelDiff }];
        const before = sceneComponentSummary(previous);
        const dataAccessChanged = !isDeepStrictEqual(previous.dataBinding, component.dataBinding);
        const eventsChanged = events.some(event => event.componentId === component.id) && !isDeepStrictEqual(previous.events, component.events);
        const variableReferencesChanged = variables.length > 0 && (
          !eventsChanged && !isDeepStrictEqual(previous.events, component.events) ||
          !isDeepStrictEqual(record(previous.config).bimBinding, record(component.config).bimBinding)
        );
        if (isDeepStrictEqual(before, next) && !dataAccessChanged && !variableReferencesChanged && !eventsChanged && !labels.length) return [];
        return [{ id: component.id, type: component.type, previous: before, next, ...labelDiff,
          ...(dataAccessChanged ? { dataAccessChanged: true } : {}),
          ...(eventsChanged ? { eventsChanged: true } : {}),
          ...(variableReferencesChanged ? { variableReferencesChanged: true } : {}) }];
      });
      for (const component of initial.values()) {
        if (!remaining.has(component.id)) differences.push({
          id: component.id, type: component.type, previous: sceneComponentSummary(component), next: null,
        });
      }
      const survivingEvents = events.filter(event => remaining.has(event.componentId));
      if (differences.length || variables.length || survivingEvents.length || cameras.length || settings.length) return {
        kind: 'scene', id, beforeHash: projectRequestHash(document), steps, differences,
        ...(parentVariablesHash === undefined ? {} : { parentVariablesHash }),
        ...(variables.length ? { variables } : {}),
        ...(survivingEvents.length ? { events: survivingEvents } : {}),
        ...(cameras.length ? { cameras } : {}),
        ...(settings.length ? { settings } : {}),
      };
    },
  };
}

export function applySceneChange(document: DataRecord, change: SceneChange, parent?: unknown) {
  if (projectRequestHash(document) !== change.beforeHash) {
    throw cliError(409, 'SCENE_DOCUMENT_CHANGED', '场景内容已变化，请重新预检');
  }
  if (change.parentVariablesHash !== undefined && projectRequestHash(parent ?? null) !== change.parentVariablesHash) {
    throw cliError(409, 'SCENE_PAGE_VARIABLES_CHANGED', '父页面变量已变化，请重新预检');
  }
  let working = { ...document, components: sceneComponents(document) };
  for (const step of change.steps) {
    const { components } = working;
    if (step.kind === 'add') {
      if (step.copiedFrom) assertCopyAvailable(step.component.type);
      assertNameAvailable(components, componentName(step.component));
      components.push(step.component);
    } else if (step.kind === 'remove') {
      const { index } = editableComponent(components, step.target.id);
      components.splice(index, 1);
    } else if (step.kind === 'set-locked') {
      setComponentLocked(components, step.id, step.locked);
    } else if (step.kind === 'bind') {
      bind(components, step.id, step.model);
    } else if (step.kind === 'data-access') {
      applyDataSource(components, step.id, step.source);
    } else if (step.kind === 'data-access-unbind') {
      removeDataAccess(components, step.id, step.bindingId);
    } else if (step.kind === 'variable-binding') {
      bindVariable(components, step.id, step.property, step.name);
    } else if (step.kind === 'variable-save' || step.kind === 'variable-remove') {
      working = applySceneVariable(working, step, parent);
    } else if (step.kind === 'event') {
      const { component, index } = editableComponent(components, step.id);
      components[index] = { ...component, events: step.events };
    } else if (step.kind === 'camera') {
      working = { ...working, ...step.patch };
    } else if (step.kind === 'settings') {
      working = { ...working, [step.key]: step.config };
    } else if (step.kind === 'tour') {
      const { component, index } = editableComponent(components, step.id);
      components[index] = { ...component, config: step.config };
    } else if (step.kind === 'labels') {
      const { component, index } = editableComponent(components, step.id);
      components[index] = { ...component, config: { ...record(component.config), labels: step.labels } };
    } else {
      update(components, step.id, step.patch);
    }
  }
  return working;
}
