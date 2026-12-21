import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Layer = { id: string; component: DataRecord };
type Reference = { componentId: string; ownerId: string | null; path: string[] };

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export async function assertPageLayerRemovalReferences(document: DataRecord, layers: Layer[], removed: ReadonlySet<string>) {
  const { migrateLegacyEventsToBlueprint, parseComponentPropertyPath, readComponentBlueprint } = await import('@w3d/screen-core/blueprint');
  const { templatePanelOwner } = await import('@w3d/screen-core/author-layers');
  const references: Reference[] = [];
  let count = 0;

  const check = (ownerId: string | null, value: unknown, path: string[]) => {
    if (typeof value !== 'string' || !removed.has(value)) return;
    count++;
    if (references.length < 50) references.push({ ownerId, componentId: value, path });
  };
  const paths = (ownerId: string | null, value: unknown, path: string[]) => {
    if (typeof value !== 'string') return;
    for (const property of value.split(',').map(item => item.trim()).filter(Boolean)) {
      check(ownerId, parseComponentPropertyPath(property).componentId, path);
    }
  };
  const bindings = (ownerId: string | null, values: unknown, base: string[]) => {
    for (const [field, value] of Object.entries(record(values))) {
      const binding = record(value);
      if (binding.type !== 'component') continue;
      const key = binding.sourceValue == null ? 'value' : 'sourceValue';
      paths(ownerId, binding[key], [...base, field, key]);
    }
  };
  const fields = (ownerId: string, values: unknown, base: string[], keys: readonly string[]) => {
    for (const [index, value] of list(values).entries()) for (const key of keys) {
      check(ownerId, record(value)[key], [...base, String(index), key]);
    }
  };
  const actionSources = (ownerId: string, value: unknown, base: string[]) => {
    if (Array.isArray(value)) {
      value.forEach((child: unknown, index) => actionSources(ownerId, child, [...base, String(index)]));
      return;
    }
    const config = record(value);
    if (config.sourceType === 'component') paths(ownerId, config.sourceValue, [...base, 'sourceValue']);
    for (const [key, child] of Object.entries(config)) if (child && typeof child === 'object') {
      actionSources(ownerId, child, [...base, key]);
    }
  };

  bindings(null, record(document.editCanvasConfig).variableBindings, ['editCanvasConfig', 'variableBindings']);
  for (const { id, component } of layers) {
    const option = record(component.option);
    for (const field of ['sceneRef', 'filterQuerySourceId', 'nativeSceneTarget']) check(id, option[field], ['option', field]);
    const panelOwner = templatePanelOwner({ ...component, id, option } as Parameters<typeof templatePanelOwner>[0]);
    check(id, panelOwner?.screenId, ['option', 'screenId']);
    fields(id, option.dataBindings, ['option', 'dataBindings'], ['targetComponentId']);
    fields(id, option.workspaceBindings, ['option', 'workspaceBindings'], ['componentId', 'overlayId', 'containerId']);

    const request = record(component.request), access = record(request.dataAccessConfig), model = record(request.dataModelConfig);
    for (const [index, entry] of list(access.inputParams).entries()) {
      const parameter = record(entry);
      if (parameter.valueSource !== 'component') continue;
      for (const field of ['sourceComponentId', 'sourceKey']) check(id, parameter[field], ['request', 'dataAccessConfig', 'inputParams', String(index), field]);
    }
    fields(id, record(model.parameterBindings).sharedDependencies, ['request', 'dataModelConfig', 'parameterBindings', 'sharedDependencies'], ['componentId']);
    bindings(id, component.variableBindings, ['variableBindings']);

    const block = record(component.block);
    if (block.schemaVersion === 'glrich.component-block/v1') {
      for (const key of ['parameters', 'channels']) for (const [index, entry] of list(block[key]).entries()) {
        fields(id, record(entry).targets, ['block', key, String(index), 'targets'], ['componentId']);
      }
      fields(id, block.events, ['block', 'events'], ['componentId']);
    }

    const events = record(component.events);
    const legacy = ['baseEvent', 'advancedEvents'].some(key => Object.values(record(events[key])).some(code => typeof code === 'string' && code.includes('// CONFIG:')));
    const blueprint = readComponentBlueprint(component) ?? (legacy ? migrateLegacyEventsToBlueprint(component, []) : undefined);
    for (const [index, node] of list(blueprint?.nodes).entries()) {
      const data = record(record(node).data), base = ['events', 'blueprint', 'nodes', String(index), 'data'];
      for (const [targetIndex, target] of list(data.targetComponents).entries()) check(id, target, [...base, 'targetComponents', String(targetIndex)]);
      for (const [conditionIndex, value] of list(data.simpleConditions).entries()) {
        const condition = record(value);
        for (const side of ['left', 'right']) if (condition[side + 'Type'] === 'component') {
          paths(id, condition[side + 'Value'], [...base, 'simpleConditions', String(conditionIndex), side + 'Value']);
        }
      }
      actionSources(id, data.actionConfig, [...base, 'actionConfig']);
    }
  }
  if (count) throw cliError(409, 'PAGE_COMPONENT_IN_USE', '页面图层仍有结构化引用，请先移除或调整引用', { count, references });
}
