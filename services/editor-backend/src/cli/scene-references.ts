import { w3dComponentConfigReferences } from '@w3d/contracts';
import { cliError } from './protocol';
import type { SceneComponent } from './scene-document';

type DataRecord = Record<string, unknown>;
export type SceneRemovalTarget = { id: string; type: string; aliases: string[] };
export type SceneRemovalReference = { componentId: string; ownerId: string; path: string[] };

function record(value: unknown): DataRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
}

function records(value: unknown): DataRecord[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export function sceneRemovalTarget(component: SceneComponent): SceneRemovalTarget {
  const config = record(component.config);
  const aliases = [config.id, component.name, config.name]
    .flatMap(value => value == null || !String(value).trim() ? [] : [String(value).trim()]);
  return { id: component.id, type: component.type, aliases: [...new Set(aliases)] };
}

export function assertSceneRemovalReferences(
  document: DataRecord, components: SceneComponent[], removed: SceneRemovalTarget[], pageReferences: SceneRemovalReference[] = [],
) {
  if (!removed.length) return;
  const references = [...pageReferences];
  const removedById = new Map(removed.map(item => [item.id, item]));
  const liveTypes = new Map(components.map(item => [item.id, item.type]));
  function check(value: unknown, ownerId: string, path: string[], type?: string) {
    if (value == null || value === '') return;
    const id = String(value).trim();
    const explicit = removedById.get(id);
    const matches = explicit && (!type || explicit.type === type) ? [explicit] :
      !type || liveTypes.get(id) === type ? [] :
        removed.filter(item => item.type === type && item.aliases.includes(id));
    for (const target of matches) {
      references.push({ componentId: target.id, ownerId, path });
    }
  }
  for (const component of components) {
    const { id, type } = component;
    for (const reference of w3dComponentConfigReferences(type, record(component.config))) {
      check(reference.reference, id, ['config', ...reference.path], reference.type);
    }
    for (const [eventIndex, event] of records(component.events).entries()) {
      const eventPath = ['events', String(eventIndex)];
      check(record(event.methodCallConfig).targetComponentId, id, [...eventPath, 'methodCallConfig', 'targetComponentId']);
      const graph = record(event.blueprint);
      for (const [nodeIndex, node] of records(graph.nodes).entries()) {
        const data = record(node.data);
        const path = [...eventPath, 'blueprint', 'nodes', String(nodeIndex), 'data'];
        check(data.componentId, id, [...path, 'componentId']);
        check(data.targetComponentId, id, [...path, 'targetComponentId']);
        for (const [index, entry] of records(data.conditionInputs).entries()) {
          check(entry.componentId, id, [...path, 'conditionInputs', String(index), 'componentId']);
        }
      }
    }
  }
  for (const [index, rule] of records(document.alarmRules).entries()) {
    const id = typeof rule.id === 'string' ? rule.id : String(index);
    const path = ['alarmRules', String(index)];
    check(rule.sourceComponentId, id, [...path, 'sourceComponentId']);
    check(rule.targetComponentId, id, [...path, 'targetComponentId']);
    for (const [actionIndex, action] of records(rule.actions).entries()) {
      check(action.componentId, id, [...path, 'actions', String(actionIndex), 'componentId']);
    }
  }
  if (references.length) {
    throw cliError(409, 'SCENE_COMPONENT_IN_USE', '三维组件仍有结构化引用，请先移除或调整引用', {
      count: references.length, references: references.slice(0, 50),
    });
  }
}
