import type { CliPageEventOperation } from '@w3d/contracts/schemas';
import type { ScreenComponent } from '@w3d/screen-core/author-layers';
import type { BlueprintFlow, BlueprintNode, ComponentEventBlueprint } from '@w3d/screen-core/blueprint';
import { parse } from 'acorn';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';
import { addBlueprintSteps, eventValueFields, type BlueprintTools, type EventResolvers, type EventValueFields } from './page-events/steps';
import { isChoiceDisplayType } from './choice-display';

type DataRecord = Record<string, unknown>;
type Upsert = Extract<CliPageEventOperation, { op: 'page.event.upsert' }>;
type EventGroup = 'baseEvent' | 'advancedEvents';
type EventBranch = {
  flowId: string; trigger: string; label: string; enabled: boolean; actions: ReturnType<typeof summarizeAction>[];
  controlFlow?: {
    entry: string; nodes: ReturnType<typeof summarizeNode>[];
    edges: { source: string; target: string; handle: string }[];
  };
};
export type PageEventChange = {
  kind: 'page-event'; id: string; operation: CliPageEventOperation['op']; previousHash: string;
  blueprint: ComponentEventBlueprint; group: EventGroup; trigger: string; code: string | null;
  previous: EventBranch | null; next: EventBranch | null;
};

const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

function readBlueprint(component: DataRecord, tools: BlueprintTools) {
  const graph = tools.readComponentBlueprint(component);
  if (!graph) return null;
  if (graph.version !== 1 || !Array.isArray(graph.flows) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) ||
      graph.flows.some(flow => !flow || typeof flow.id !== 'string' || typeof flow.trigger !== 'string' || typeof flow.eventNodeId !== 'string') ||
      graph.nodes.some(node => !node || typeof node.id !== 'string' || !node.data) ||
      graph.edges.some(edge => !edge || typeof edge.id !== 'string' || typeof edge.source !== 'string' || typeof edge.target !== 'string')) {
    throw cliError(409, 'EVENT_BLUEPRINT_INVALID', '事件蓝图格式无法安全编辑，请在网页编辑器中检查');
  }
  return tools.normalizeBlueprintForComponent(graph, component);
}

function eventTriggers(component: DataRecord, tools: BlueprintTools) {
  return tools.blueprintTriggers({ ...component, option: record(component.option) } as ScreenComponent);
}

function eventValueVariable(action: string, config: DataRecord) {
  if (config.sourceType !== 'variable' || typeof config.sourceValue !== 'string') return;
  if (action === 'setDisplayLayer' || action === 'setValue' && config.targetType === 'componentValue' || eventAssignmentTarget(action, config)) return config.sourceValue;
}

function eventAssignmentTarget(action: string, config: DataRecord) {
  if ((action === 'setVariable' || action === 'setValue') && config.targetType === 'sharedVariable' && typeof config.targetVariableName === 'string') {
    return config.targetVariableName.trim();
  }
}

export function assertNoEventValueVariableReferences(layers: readonly { id: string; component: DataRecord }[], name: string, tools: BlueprintTools) {
  const references = layers.flatMap(({ id, component }) => {
    const graph = tools.readComponentBlueprint(component);
    if (!Array.isArray(graph?.nodes)) return [];
    return graph.nodes.flatMap(node => {
      const data = record(node?.data), action = record(data.action).id, config = record(data.actionConfig);
      if (typeof action !== 'string') return [];
      return eventValueVariable(action, config) === name || eventAssignmentTarget(action, config) === name ? [{ componentId: id, nodeId: node.id }] : [];
    });
  });
  if (references.length) {
    throw cliError(409, 'PAGE_VARIABLE_IN_USE', '页面事件仍在读取或写入此变量，请先修改或移除引用', { variable: name, references: references.slice(0, 50) });
  }
}

export async function assertChoiceEventValueType(component: DataRecord, previousValue: EventValueFields['value'], componentId: string) {
  const type = String(record(component.chartConfig).key || component.key || '');
  if (!isChoiceDisplayType(type) || !previousValue || eventValueFields(component, 'dataChange').value === previousValue) return;
  const tools = await import('@w3d/screen-core/blueprint');
  const graph = tools.readComponentBlueprint(component);
  if (!Array.isArray(graph?.nodes)) return;
  const node = graph.nodes.find(node => {
    const data = record(node?.data), config = record(data.actionConfig);
    return config.validateVariableType === true && config.sourceType === 'event' && config.sourceValue === 'value' && config.eventFieldType === previousValue;
  });
  if (node) {
    throw cliError(409, 'EVENT_VALUE_FIELD_IN_USE', '请先修改使用此选项值类型的事件动作', { componentId, nodeId: node.id });
  }
}

function summarizeAction({ data }: BlueprintNode) {
  const action = data.action?.id ?? '', targets = data.targetComponents ?? [];
  const base = { action, targets }, config = record(data.actionConfig);
  const variable = eventValueVariable(action, config);
  const targetVariable = eventAssignmentTarget(action, config);
  if (targetVariable) return { ...base, settings: { targetVariable,
    source: variable !== undefined ? { kind: 'page-variable', variable } :
      config.validateVariableType === true && config.sourceType === 'event' ? { kind: 'event-field', field: config.sourceValue, type: config.eventFieldType } :
        { kind: config.sourceType === 'static' ? 'static' : 'existing' },
  } };
  if (variable !== undefined) return { ...base, settings: { variable } };
  if (action === 'playAnimation') return { ...base, settings: {
    preset: config.type ?? 'fadeIn', durationMs: typeof config.duration === 'number' ? Math.round(1000 * config.duration) : 500,
    delayMs: typeof config.delay === 'number' ? Math.round(1000 * config.delay) : 0,
    easing: config.easing ?? 'ease-in-out', direction: config.direction ?? 'normal', iterations: config.iterationCount ?? 1,
    properties: config.properties ?? ['opacity', 'transform'],
  } };
  if (action === 'requestData' && (!Array.isArray(config.paramMappings) || !config.paramMappings.length)) {
    return { ...base, settings: { mode: 'current-binding' } };
  }
  if (action === 'setValue' && config.targetType === 'componentValue' && config.sourceType === 'static' && typeof config.sourceValue === 'string') {
    return { ...base, settings: { text: config.sourceValue } };
  }
  if (action === 'setDisplayLayer' && config.sourceType === 'static') {
    const layer = typeof config.sourceValue === 'number' || typeof config.sourceValue === 'string' ? Number(config.sourceValue) : NaN;
    if (Number.isSafeInteger(layer) && layer >= 0) return { ...base, settings: { layer } };
  }
  return base;
}

function summarizeNode(node: BlueprintNode) {
  const { id, type, data } = node;
  const base = { id, type, label: data.label };
  if (type === 'action') return { ...base, ...summarizeAction(node) };
  if (type === 'condition') return {
    ...base, conditions: (data.simpleConditions ?? []).flatMap(condition =>
      condition.comparisonMode === 'typed' && condition.leftType === 'variable' && condition.rightType === 'static'
        ? [{ variable: condition.leftValue, comparison: condition.operator, value: condition.rightValue }] : []),
  };
  if (type === 'switch' && data.switchVariable !== undefined) return {
    ...base, variable: data.switchVariable, cases: (data.switchCases ?? []).map(item => ({ handle: 'case_' + item.id, value: item.value })),
  };
  return base;
}

function summarize(graph: ComponentEventBlueprint, flow: BlueprintFlow, tools: BlueprintTools): EventBranch {
  const included = tools.blueprintBranchNodeIds(graph, [flow.eventNodeId]);
  const nodes = graph.nodes.filter(node => included.has(node.id));
  const hasControl = nodes.some(node => ['condition', 'switch', 'sequence'].includes(node.type));
  return {
    flowId: flow.id, trigger: flow.trigger, label: flow.triggerLabel, enabled: flow.enabled !== false,
    actions: nodes.filter(node => node.type === 'action').map(summarizeAction),
    ...(hasControl ? { controlFlow: {
      entry: flow.eventNodeId,
      nodes: nodes.map(summarizeNode),
      edges: graph.edges.filter(edge => edge.kind !== 'data' && included.has(edge.source) && included.has(edge.target))
        .map(edge => ({ source: edge.source, target: edge.target, handle: edge.sourceHandle ?? 'out' })),
    } } : {}),
  };
}

function isGenerated(code: unknown, tools: BlueprintTools) {
  return typeof code === 'string' && code.startsWith(tools.BLUEPRINT_CODE_MARK) && code.split('\n', 3).some(line => line.startsWith(tools.BLUEPRINT_CONFIG_PREFIX));
}

export function inspectPageEvents(component: DataRecord, tools: BlueprintTools) {
  const blueprint = readBlueprint(component, tools), events = record(component.events);
  const branches = blueprint?.flows.map(flow => summarize(blueprint, flow, tools)) ?? [];
  const scriptedTriggers = (['baseEvent', 'advancedEvents'] as const).flatMap(group =>
    Object.entries(record(events[group])).flatMap(([trigger, code]) => typeof code === 'string' && code.trim() &&
      (!isGenerated(code, tools) || !branches.some(flow => flow.trigger === trigger)) ? [{ trigger, group }] : []));
  return {
    triggers: eventTriggers(component, tools).map(({ value, label, source }) => {
      const valueFields = eventValueFields(component, value);
      return { trigger: value, label, source, ...(Object.keys(valueFields).length ? { valueFields } : {}) };
    }),
    branches, scriptedTriggers,
  };
}

function replaceBranch(
  graph: ComponentEventBlueprint, operation: Upsert, trigger: ReturnType<BlueprintTools['blueprintTriggers']>[number],
  previous: BlueprintFlow | undefined, resolvers: EventResolvers, tools: BlueprintTools, fields: EventValueFields,
) {
  const index = previous ? graph.flows.indexOf(previous) : graph.flows.length;
  const created = tools.createEventNode(trigger, index);
  if (previous) {
    const node = graph.nodes.find(item => item.id === previous.eventNodeId);
    if (node?.position) created.node.position = node.position;
    created.flow.id = previous.id;
    created.node.id = created.flow.eventNodeId = previous.eventNodeId;
    tools.removeBlueprintBranch(graph, previous.id);
  }
  created.flow.enabled = operation.enabled ?? (previous?.enabled !== false);
  graph.flows.splice(index, 0, created.flow);
  graph.nodes.push(created.node);
  graph.edges.push({ ...created.edge, source: graph.rootNodeId, target: created.node.id });
  addBlueprintSteps(graph, created.node, operation.actions, resolvers, tools, fields);
  return created.flow;
}

function compileTrigger(graph: ComponentEventBlueprint, group: EventGroup, trigger: string, tools: BlueprintTools) {
  try {
    const code = tools.compileBlueprintTrigger(graph, trigger);
    if (typeof code !== 'string') return null;
    const args = group === 'baseEvent' ? 'mouseEvent, components, chartEditStore, sourceComponentId' : 'e, components, node_modules';
    parse(`async function handler(${args}) {\n${code}\n}`, { ecmaVersion: 'latest' });
    return code;
  } catch {
    throw cliError(422, 'EVENT_BLUEPRINT_INVALID', '事件蓝图无法生成有效的运行时代码');
  }
}

export function planPageEventChange(
  document: DataRecord, target: { id: string; component: DataRecord }, operation: CliPageEventOperation,
  resolvers: EventResolvers, tools: BlueprintTools,
): PageEventChange | undefined {
  const { component, id } = target;
  const graph = readBlueprint(component, tools) ?? tools.createDefaultBlueprint(component);
  const stored = operation.flowId === undefined ? undefined : graph.flows.find(flow => flow.id === operation.flowId);
  if (operation.flowId !== undefined && !stored) throw cliError(404, 'RESOURCE_NOT_FOUND', '找不到指定的事件入口');
  const trigger = operation.op === 'page.event.upsert' ? operation.trigger : stored!.trigger;
  if (stored && stored.trigger !== trigger) throw cliError(409, 'EVENT_TRIGGER_MISMATCH', '替换入口必须使用其当前触发器');
  const supported = eventTriggers(component, tools).find(candidate => candidate.value === trigger);
  if (operation.op === 'page.event.upsert' && !supported) throw cliError(422, 'EVENT_TRIGGER_UNAVAILABLE', '目标组件没有此触发器');
  const group = Object.hasOwn(tools.advancedEventLabels, trigger) ? 'advancedEvents' : 'baseEvent';
  const events = record(component.events);
  const current = record(events[group])[trigger];
  if (current !== undefined && (typeof current !== 'string' || (current.trim() &&
      (!isGenerated(current, tools) || !graph.flows.some(flow => flow.trigger === trigger))))) {
    throw cliError(409, 'EVENT_SCRIPT_PROTECTED', '触发器使用独立脚本，请在网页编辑器中处理该脚本');
  }
  const previous = stored ? summarize(graph, stored, tools) : null;
  let next: BlueprintFlow | undefined;
  if (operation.op === 'page.event.upsert') {
    next = replaceBranch(graph, operation, supported!, stored, resolvers, tools, eventValueFields(component, trigger));
  } else if (operation.op === 'page.event.set-enabled') {
    if ((stored!.enabled !== false) === operation.enabled) return;
    stored!.enabled = operation.enabled;
    next = stored;
  } else {
    tools.removeBlueprintBranch(graph, stored!.id);
  }
  graph.updatedAt = Date.now();
  const related = graph.flows.filter(flow => flow.trigger === trigger);
  const included = tools.blueprintBranchNodeIds(graph, related.map(flow => flow.eventNodeId));
  included.add(graph.rootNodeId);
  const checked = tools.validateBlueprint({
    ...graph, flows: related, nodes: graph.nodes.filter(node => included.has(node.id)),
    edges: graph.edges.filter(edge => included.has(edge.source) && included.has(edge.target)),
  });
  if (!checked.valid) throw cliError(422, 'EVENT_BLUEPRINT_INVALID', '事件蓝图校验失败', { errors: checked.errors });
  const change: PageEventChange = {
    kind: 'page-event', id, operation: operation.op, previousHash: projectRequestHash(document), blueprint: graph, group, trigger,
    code: compileTrigger(graph, group, trigger, tools), previous, next: next ? summarize(graph, next, tools) : null,
  };
  writeEventChange(component, change);
  return change;
}

function writeEventChange(component: DataRecord, change: PageEventChange) {
  const events = record(component.events), group = { ...record(events[change.group]) };
  if (change.code === null) delete group[change.trigger];
  else Object.defineProperty(group, change.trigger, { value: change.code, enumerable: true, writable: true, configurable: true });
  component.events = { ...events, blueprint: change.blueprint, [change.group]: group };
}

export function applyPageEventChange(document: DataRecord, component: DataRecord, change: PageEventChange) {
  if (projectRequestHash(document) !== change.previousHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '事件蓝图或引用已变化，请重新预检');
  writeEventChange(component, change);
}
