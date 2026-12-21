import { cliSceneEventTriggerSchema, type CliSceneEventAction, type CliSceneEventOperation } from '@w3d/contracts/schemas';
import { validateVariableValue, type VariableType } from '@w3d/variables';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { w3dComponentDefaults } from '../ai/w3d/catalog';
import { cliError } from './protocol';
import type { SceneComponent } from './scene-document';

type DataRecord = Record<string, unknown>;
type Upsert = Extract<CliSceneEventOperation, { op: 'scene.event.upsert' }>;
type VariableSelector = Extract<CliSceneEventAction, { action: 'set-variable' }>['variable'];
type Resolvers = {
  variable(target: VariableSelector): { name: string; type: VariableType };
  component(target: Upsert['target']): SceneComponent;
};
type Node = { id: string; type: string; x: number; y: number; data: DataRecord };
type Edge = { id: string; source: string; target: string };
type Blueprint = { nodes: Node[]; edges: Edge[] };
type EventEntry = { id: string; type: string } & DataRecord;
export type SceneEventStep = { kind: 'event'; id: string; events: unknown[] };
export type SceneEventDiff = { componentId: string; eventId: string; operation: CliSceneEventOperation['op'];
  previous: ReturnType<typeof summarize> | null; next: ReturnType<typeof summarize> | null };

const pointerTriggers = new Set<string>(['onClick', 'onDoubleClick', 'onHover', 'onHoverOut']);
const pickableTypes = new Set(['Mesh', 'ModelLoader', 'AreaBlock']);
const comparators = { eq: '===', ne: '!==', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;
const guardedOperators = new Set(['gt', 'gte', 'lt', 'lte']);
const scalarTypes = new Set(['number', 'boolean', 'string']);
const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function sceneEventTriggers(type: string) {
  if (!w3dComponentDefaults(type)) return [];
  return cliSceneEventTriggerSchema.options.filter(value => !pointerTriggers.has(value) || pickableTypes.has(type)).map(trigger => ({
    trigger, targetFilterRequired: type === 'ModelLoader' && pointerTriggers.has(trigger),
  }));
}

function eventArray(component: SceneComponent) {
  const source = component.events;
  if (source === undefined || source === null) return [];
  if (!Array.isArray(source)) throw cliError(409, 'EVENT_BLUEPRINT_INVALID', '三维事件文档无法安全读取，请在网页中检查');
  return source as DataRecord[];
}

function reachable(event: DataRecord) {
  const graph = record(event.blueprint);
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const nodes = graph.nodes.map(record), edges = graph.edges.map(record);
  if (nodes.some(node => typeof node.id !== 'string' || typeof node.type !== 'string') || new Set(nodes.map(node => node.id)).size !== nodes.length) return null;
  const byId = new Map(nodes.map(node => [node.id, node]));
  const triggers = nodes.filter(node => node.type === 'trigger');
  const legacy = triggers.filter(node => record(node.data).eventType === event.type);
  const entry = event.blueprintTriggerNodeId || triggers.find(node => record(node.data).eventId === event.id)?.id ||
    (legacy.length === 1 ? legacy[0].id : undefined);
  if (typeof entry !== 'string' || byId.get(entry)?.type !== 'trigger') return null;
  const outgoing = new Map<unknown, DataRecord[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge);
    outgoing.set(edge.source, list);
  }
  const visited = new Set<unknown>();
  const pending = [entry];
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    if (!byId.has(id)) return null;
    visited.add(id);
    for (const { target } of outgoing.get(id) ?? []) {
      if (typeof target !== 'string') return null;
      pending.push(target);
    }
  }
  return { entry, visited, nodes: nodes.filter(node => visited.has(node.id)), edges: edges.filter(edge => visited.has(edge.source)) };
}

function writable(event: DataRecord, branch: ReturnType<typeof reachable>) {
  return event.handlerType === 'blueprint' && typeof event.id === 'string' && typeof event.type === 'string' && !!branch &&
    !(typeof event.handler === 'string' && event.handler.trim()) &&
    !branch.nodes.some(({ type, data }) => {
      const { conditionMode, conditionInputs } = record(data);
      return type === 'code' || conditionMode === 'code' ||
        Array.isArray(conditionInputs) && conditionInputs.some(input => record(input).source === 'code');
    });
}

function summarize(value: unknown) {
  const event = record(value);
  const branch = reachable(event), editable = writable(event, branch);
  const filter = record(event.targetFilter);
  return {
    eventId: typeof event.id === 'string' ? event.id : null, trigger: typeof event.type === 'string' ? event.type : null,
    enabled: event.enabled !== false, editable,
    ...(event.targetFilter ? { targetFilter: { mode: filter.mode, meshNames: filter.meshNames, nodePaths: filter.nodePaths, includeChildren: filter.includeChildren } } : {}),
    ...(branch ? { controlFlow: {
      entry: branch.entry,
      nodes: branch.nodes.slice(0, 100).map(({ id, type, data }) => {
        const { variableName, targetComponentId, methodName, conditionInputs } = record(data);
        return { id, type, ...(type === 'variable' ? { variable: variableName } : {}),
          ...(type === 'method' ? { targetComponentId, method: methodName } : {}),
          ...(type === 'condition' && Array.isArray(conditionInputs) ? {
            variables: conditionInputs.filter(input => record(input).source === 'variable').map(input => record(input).variableName),
          } : {}) };
      }),
      edges: branch.edges.slice(0, 100).map(({ source, target }) => ({ source, target })),
      truncated: branch.nodes.length > 100 || branch.edges.length > 100,
    } } : {}),
  };
}

export function inspectSceneEvents(component: SceneComponent) {
  const entries = eventArray(component).map(summarize);
  const ids = new Map<string, number>();
  for (const { eventId } of entries) if (eventId) ids.set(eventId, (ids.get(eventId) ?? 0) + 1);
  for (const entry of entries) if (entry.eventId && ids.get(entry.eventId)! > 1) entry.editable = false;
  return { triggers: sceneEventTriggers(component.type), entries };
}

function literal(value: unknown): string {
  const json = JSON.stringify(value);
  return value !== null && typeof value === 'object' ? 'JSON.parse(' + JSON.stringify(json) + ')' : json;
}

function conditionData(condition: Extract<CliSceneEventAction, { action: 'when' }>['condition'], resolve: Resolvers['variable']) {
  const { value, operator } = condition;
  const { name, type } = resolve(condition.variable);
  const ordered = guardedOperators.has(operator);
  const valid = ordered ? type === 'number' && typeof value === 'number' :
    operator === 'contains' ? type === 'string' && typeof value === 'string' || type === 'array' :
    value === null || scalarTypes.has(type) && typeof value === type;
  if (!valid) throw cliError(422, 'EVENT_CONDITION_TYPE_MISMATCH', '条件操作符或比较值与三维变量类型不兼容', { type, operator });
  const valueExpression = literal(value);
  let expression: string;
  if (operator === 'contains') {
    expression = (type === 'array' ? 'Array.isArray(value1)' : 'typeof value1 === "string"') + ' && value1.includes(' + valueExpression + ')';
  } else {
    expression = (ordered ? 'typeof value1 === "number" && ' : '') + 'value1 ' + comparators[operator] + ' ' + valueExpression;
  }
  return { label: '判断条件', conditionMode: 'expression', expression, conditionInputs: [{ id: randomUUID(), alias: 'value1', source: 'variable', variableName: name }] };
}

function addActions(graph: Blueprint, parent: string, actions: CliSceneEventAction[], resolve: Resolvers, trigger: Upsert['trigger']) {
  for (const action of actions) {
    if (graph.nodes.length >= 22) throw cliError(422, 'EVENT_ACTION_LIMIT', '一个三维事件入口最多包含 20 个动作与条件');
    let type: string, data: DataRecord;
    if (action.action === 'when') {
      type = 'condition';
      data = conditionData(action.condition, resolve.variable);
    } else if (action.action === 'set-variable') {
      type = 'variable';
      const variable = resolve.variable(action.variable);
      try {
        validateVariableValue(variable.type, action.value);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw cliError(422, 'EVENT_VARIABLE_TYPE_MISMATCH', error.message);
      }
      data = { label: '设置变量', variableName: variable.name, valueExpression: literal(action.value) };
    } else if (action.action === 'set-variable-from-route') {
      type = 'variable';
      const variable = resolve.variable(action.variable);
      if (trigger !== 'onSubrouteChange' || variable.type !== 'string') {
        throw cliError(422, 'EVENT_ROUTE_FIELD_MISMATCH', '路由字段只能在子路由切换事件中写入字符串变量');
      }
      data = { label: '记录子路由', variableName: variable.name, valueExpression: `eventData[${JSON.stringify(action.field)}]` };
    } else if (action.action === 'play-model-animation') {
      type = 'method';
      const target = resolve.component(action.target);
      if (target.type !== 'ModelLoader' || record(target.config).animations === false) {
        throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '请选择已启用动画的模型加载器');
      }
      data = { label: '播放模型动画', targetComponentId: target.id, methodName: 'playAnimation',
        parameters: [
          { source: 'static', value: action.clip },
          { source: 'static', value: { loop: action.loop ?? false } },
        ] };
    } else {
      type = 'method';
      const target = resolve.component(action.target);
      if (!w3dComponentDefaults(target.type)) throw cliError(422, 'COMPONENT_TYPE_UNAVAILABLE', '目标组件未开放三维事件显隐操作');
      data = { label: '调用组件方法', targetComponentId: target.id, methodName: action.visible ? 'show' : 'hide', parameters: [] };
    }
    const id = randomUUID(), index = graph.nodes.length - 2;
    graph.nodes.push({ id, type, x: 560 + 250 * Math.floor(index / 4), y: 60 + 130 * (index % 4), data });
    graph.edges.push({ id: randomUUID(), source: parent, target: id });
    // 同级后续动作沿父节点的下一条连线执行，条件不成立时仍会继续。
    if (action.action === 'when') addActions(graph, id, action.actions, resolve, trigger);
    else parent = id;
  }
}

function buildEvent(component: SceneComponent, operation: Upsert, previous: EventEntry | undefined, resolve: Resolvers): EventEntry {
  const trigger = sceneEventTriggers(component.type).find(item => item.trigger === operation.trigger);
  if (!trigger) throw cliError(422, 'EVENT_TRIGGER_UNAVAILABLE', '该三维组件未开放此触发器');
  if (trigger.targetFilterRequired !== !!operation.targetFilter) {
    throw cliError(422, 'EVENT_TARGET_FILTER_INVALID', trigger.targetFilterRequired ? '模型交互需指定 Mesh 名称或节点路径' : '此触发器无需模型命中目标');
  }
  const targetFilter = operation.targetFilter ? {
    enabled: true, mode: 'target',
    meshNames: [...new Set(operation.targetFilter.meshNames ?? [])], nodePaths: [...new Set(operation.targetFilter.nodePaths ?? [])],
    includeChildren: operation.targetFilter.includeChildren,
  } : null;
  const id = previous?.id ?? randomUUID(), entry = randomUUID(), at = Date.now(), createdAt = previous?.createdAt ?? at;
  const enabled = operation.enabled ?? (previous?.enabled !== false);
  const name = typeof component.name === 'string' ? component.name : component.type;
  const blueprint = {
    version: 1, componentId: component.id, componentName: name, updatedAt: at,
    nodes: [
      { id: 'component_root', type: 'root', x: 30, y: 100, data: { label: name } },
      { id: entry, type: 'trigger', x: 280, y: 60, data: { label: operation.trigger, eventId: id, eventType: operation.trigger, enabled, createdAt,
        ...(targetFilter ? { targetFilter } : {}) } },
    ] as Node[],
    edges: [{ id: randomUUID(), source: 'component_root', target: entry }],
  };
  addActions(blueprint, entry, operation.actions, resolve, operation.trigger);
  return { ...previous, id, type: operation.trigger, enabled, handlerType: 'blueprint', handler: '', methodCallConfig: null,
    blueprint, blueprintTriggerNodeId: entry, targetFilter, description: '蓝图事件流', createdAt };
}

export function planSceneEvent(component: SceneComponent, operation: CliSceneEventOperation, resolve: Resolvers) {
  const events = eventArray(component);
  const matches = operation.eventId === undefined ? [] : events.filter(event => record(event).id === operation.eventId);
  if (matches.length > 1) throw cliError(409, 'TARGET_AMBIGUOUS', '多个三维入口使用相同 ID，请在网页中检查');
  if (operation.eventId !== undefined && !matches.length) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到指定的三维事件入口');
  const previous = matches[0] as EventEntry | undefined;
  const branch = previous && reachable(previous);
  if (previous && !writable(previous, branch ?? null)) {
    throw cliError(409, 'EVENT_SCRIPT_PROTECTED', '入口含有自定义脚本或无法识别的蓝图，请在网页中维护');
  }
  let next: EventEntry | undefined;
  if (operation.op === 'scene.event.upsert') {
    if (previous && previous.type !== operation.trigger) throw cliError(409, 'EVENT_TRIGGER_MISMATCH', '替换入口需使用当前触发器');
    next = buildEvent(component, operation, previous, resolve);
  } else if (operation.op === 'scene.event.set-enabled') {
    if ((previous!.enabled !== false) === operation.enabled) return;
    next = { ...previous!, enabled: operation.enabled };
  }
  if (previous && operation.op !== 'scene.event.set-enabled' && events.some(event =>
    event !== previous && isDeepStrictEqual(record(event).blueprint, previous.blueprint) &&
    reachable(record(event))?.visited.has(branch?.entry))) {
    throw cliError(409, 'EVENT_ENTRY_IN_USE', '此入口同时被其他事件流程经过，请先在网页中解除引用');
  }
  let replacement = [...events];
  const index = previous ? events.indexOf(previous) : events.length;
  replacement.splice(index, previous ? 1 : 0, ...(next ? [next] : []));
  if (previous && next && operation.op === 'scene.event.set-enabled') {
    const blueprint = record(previous.blueprint);
    const nodes = (blueprint.nodes as DataRecord[]).map(node => node.id === branch?.entry
      ? { ...node, data: { ...record(node.data), enabled: next!.enabled } } : node);
    replacement = replacement.map(event => record(event).handlerType === 'blueprint' && isDeepStrictEqual(record(event).blueprint, blueprint)
      ? { ...event, blueprint: { ...blueprint, nodes } } : event);
  }
  return {
    step: { kind: 'event', id: component.id, events: replacement } as const,
    difference: { componentId: component.id, eventId: (next ?? previous)!.id, operation: operation.op,
      previous: previous ? summarize(previous) : null, next: next ? summarize(next) : null } satisfies SceneEventDiff,
  };
}
