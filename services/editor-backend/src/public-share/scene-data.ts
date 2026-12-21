import { hasW3DCatalogMethod } from '../ai/w3d/catalog';
import { projectRequestHash } from '../projects/project-creation-requests';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export function readStandaloneScene(projectType: unknown, configuration: unknown) {
  if (projectType !== '3d') return undefined;
  const config = record(configuration);
  return [config.w3dProjectData, config.projectData, config]
    .map(record)
    .find((scene) => {
      const settings = scene.scene ?? scene.sceneConfig;
      return Array.isArray(scene.components) ||
        Boolean(settings && typeof settings === 'object' && !Array.isArray(settings));
    });
}

function pick(source: Record<string, unknown>, fields: string[]) {
  return Object.fromEntries(
    fields.filter((field) => Object.hasOwn(source, field))
      .map((field) => [field, source[field]]),
  );
}

function projectPublicSource(source: Record<string, unknown>) {
  return {
    ...pick(source, [
      'id', 'name', 'mode', 'enabled', 'accessCode', 'accessId', 'publicSourceId',
      'timeout', 'runOnLoad', 'startupDelaySeconds', 'dataPath',
      'visualTransformConfig', 'bindProperty', 'bindProperties',
    ]),
    ...(source.mode === 'local' ? pick(source, ['localDataFormat', 'localDataContent']) : {}),
    params: records(source.params)
      .filter((pair) => !pair.valueSource || ['input', 'local'].includes(String(pair.valueSource)))
      .map((pair) => pick(pair, ['key', 'value', 'valueSource', 'variableName'])),
  };
}

export function projectPublicStandaloneScene(scene: Record<string, unknown>) {
  const publicAccessSources = records(record(scene.dataSourceConfig).publicDataSources)
    .filter((source) => source.id && source.mode === 'data-access' && source.enabled !== false);
  const publicSourceIds = new Set(publicAccessSources.map((source) => source.id));
  const rules = records(Array.isArray(scene.alarmRules)
    ? scene.alarmRules : record(scene.alarmRules).rules);
  return {
    ...pick(scene, [
      'schemaVersion', 'version', 'name', 'scene', 'sceneConfig', 'ui',
      'cameraViews', 'currentViewId', 'selectedViewId', 'buildingPoints',
      'variables', 'sharedVariables', 'trendState',
    ]),
    components: records(scene.components).map((component) => {
      const binding = record(component.dataBinding);
      return {
        ...pick(component, [
          'id', 'name', 'type', 'config', 'visible', 'previewVisible', 'locked',
          'bindings', 'variableBindings',
        ]),
        dataBinding: {
          enabled: binding.enabled === true,
          sources: records(binding.sources)
            .filter((source) => source.mode === 'local' || source.mode === 'data-access' ||
              source.mode === 'public-source' && publicSourceIds.has(source.publicSourceId))
            .filter((source) => !source.transformFn || record(source.visualTransformConfig).enabled === true)
            .map(projectPublicSource),
        },
      };
    }),
    dataSourceConfig: { publicDataSources: publicAccessSources.map(projectPublicSource) },
    alarmRules: rules.filter((rule) => !rule.sourceMode ||
      rule.sourceMode === 'variable' || rule.sourceMode === 'data-source' ||
      rule.sourceMode === 'public-source' && publicSourceIds.has(rule.sourceId))
      .map((rule) => pick(rule, [
        'id', 'name', 'sourceMode', 'sourceId', 'variableName', 'sourcePath',
        'operator', 'threshold', 'severity', 'enabled', 'muted', 'triggerDelayMs',
        'recoverDelayMs', 'autoClear', 'titleTemplate', 'messageTemplate', 'filter',
      ])),
  };
}

export function projectStandaloneRuntimeScene(scene: Record<string, unknown>) {
  const data = projectPublicStandaloneScene(scene);
  const source = records(scene.components);
  const componentById = new Map(source.map((component) => [component.id, component]));
  const events = (component: Record<string, unknown>) =>
    records(componentById.get(component.id)?.events).flatMap((event) => {
      if (event.handlerType !== 'method') return [];
      const method = record(event.methodCallConfig);
      const target = componentById.get(method.targetComponentId);
      if (!target || !hasW3DCatalogMethod(target.type, method.methodName)) return [];
      const parameters = records(method.parameters);
      if (!parameters.every(isStandaloneMethodParameter)) return [];
      return [{
        ...pick(event, ['id', 'type', 'name', 'enabled', 'once', 'filter', 'targetFilter']),
        handlerType: 'method',
        methodCallConfig: { ...pick(method, ['targetComponentId', 'methodName']), parameters },
      }];
    });
  return { ...data, components: data.components.map((component) => ({ ...component, events: events(component) })) };
}

function isStandaloneMethodParameter(parameter: Record<string, unknown>): boolean {
  if ('source' in parameter) return parameter.source === 'static' || parameter.source === 'event';
  if (typeof parameter.key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(parameter.key.trim())) return false;
  if (parameter.value === '' || parameter.value == null) return true;
  if (typeof parameter.value !== 'string') return typeof parameter.value === 'number' || typeof parameter.value === 'boolean';
  try { JSON.parse(parameter.value); return true; } catch { return false; }
}

export function collectPublishedSceneAccessCodes(
  value: unknown,
  accessCodes: Set<string>,
  fixedDataAccesses: Set<string>,
) {
  const scene = record(value);
  const publicSources = records(record(scene.dataSourceConfig).publicDataSources);
  const add = (value: unknown) => {
    const code = typeof value === 'string' ? value.trim() : '';
    if (code) accessCodes.add(code);
  };
  const findPublicAccess = (id: unknown) => {
    const source = publicSources.find((item) => item.id === id);
    return source?.enabled !== false && source?.mode === 'data-access'
      ? source
      : undefined;
  };
  const addSource = (source: Record<string, unknown>) => {
    if (typeof source.accessId !== 'string' || !source.accessId) {
      add(source.accessCode);
      return;
    }
    const params = Object.fromEntries(records(source.params).flatMap((pair) =>
      typeof pair.key === 'string' && (!pair.valueSource || pair.valueSource === 'input')
        ? [[pair.key, String(pair.value ?? '')]] : [],
    ));
    fixedDataAccesses.add(publishedFixedDataAccessKey(source.accessId, source.accessCode, params));
  };

  for (const component of records(scene.components)) {
    const binding = record(component.dataBinding);
    if (binding.enabled !== true) continue;
    for (const source of records(binding.sources)) {
      if (!source.id || source.enabled === false) continue;
      if (source.mode === 'data-access') addSource(source);
      if (source.mode === 'public-source' && source.publicSourceId) {
        const published = findPublicAccess(source.publicSourceId);
        if (published) add(published.accessCode || source.accessCode);
      }
    }
  }

  const alarmRules = Array.isArray(scene.alarmRules)
    ? scene.alarmRules
    : record(scene.alarmRules).rules;
  for (const rule of records(alarmRules)) {
    if (rule.enabled === false || rule.muted === true) continue;
    const sourceId = typeof rule.sourceId === 'string' ? rule.sourceId.trim() : '';
    if (!sourceId) continue;
    const mode = rule.sourceMode || 'data-source';
    if (mode === 'data-source') add(sourceId);
    if (mode === 'public-source') add(findPublicAccess(sourceId)?.accessCode);
  }
}

export function publishedFixedDataAccessKey(id: string, code: unknown, params: unknown, completeResult = false, blueprintOutput?: unknown) {
  return projectRequestHash([id, code, params ?? {}, ...(completeResult ? [true] : []), ...(blueprintOutput ? [blueprintOutput] : [])]);
}

export function publishedBlueprintAccessKey(code: string, blueprintOutput: unknown) {
  return projectRequestHash([code.trim(), blueprintOutput]);
}

