import type { CliEventAction, CliEventValueField } from '@w3d/contracts/schemas';
import type { BlueprintNode, BlueprintScalar, ComponentEventBlueprint } from '@w3d/screen-core/blueprint';
import { validateVariableValue, type VariableDefinition, type VariableType } from '@w3d/variables';
import { canEditStaticText } from '../component-defaults';
import { controlValueBinding } from '../control-value-binding';
import { cliError } from '../protocol';

export type BlueprintTools = typeof import('@w3d/screen-core/blueprint');
type Condition = Extract<CliEventAction, { action: 'if' }>;
type Switch = Extract<CliEventAction, { action: 'switch' }>;
type Control = Condition | Switch;
type LeafAction = Exclude<CliEventAction, Control>;
type VariableTarget = Condition['when']['variable'];
type LayerTarget = Extract<LeafAction, { action: 'show' | 'hide' | 'toggle' }>['targets'][number];
type EventLayer = { id: string; type: string; component: Record<string, unknown> };
export type EventValueFields = Partial<Record<CliEventValueField, VariableType>>;

export type EventResolvers = {
  component: (target: LayerTarget) => EventLayer;
  variable: (target: VariableTarget) => VariableDefinition;
  pageExists: (pageUid: string) => boolean;
};

const operators = { eq: '===', ne: '!==', gt: '>', gte: '>=', lt: '<', lte: '<=', contains: 'includes' } as const;
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function eventValueFields(component: EventLayer['component'], trigger: string): EventValueFields {
  const type = String(record(component.chartConfig).key || component.key || '');
  if (trigger === 'click' && type === 'InputsButton') return { active: 'boolean' };
  if (trigger !== 'dataChange') return {};
  if (type === 'InputsPagination') return { value: 'number', pageSize: 'number' };
  const value = controlValueBinding(component)?.acceptedTypes[0];
  return value ? { value } : {};
}

export function pageEventTargetActions({ component, type }: EventLayer) {
  const request = record(component.request), mode = Number(request.requestDataType ?? 0);
  const refreshable = mode === 3 ? record(request.dataModelConfig).modelId :
    mode === 4 ? record(request.dataAccessConfig).accessCode || request.requestDataAccessCode : undefined;
  const staticText = canEditStaticText(component, type) && typeof record(component.option).dataset === 'string' &&
    !record(component.variableBindings).dataset;
  return [
    ...(typeof refreshable === 'string' && refreshable.trim() ? ['refresh-data' as const] : []),
    ...(staticText ? ['set-component-text' as const] : []),
  ];
}

function resolveTargets(resolvers: EventResolvers, targets: LayerTarget[]) {
  const layers = targets.map(resolvers.component);
  if (new Set(layers.map(({ id }) => id)).size !== layers.length) throw cliError(400, 'INVALID_ARGUMENT', '事件动作目标重复');
  return layers;
}

function runtimeVariable(resolvers: EventResolvers, target: VariableTarget) {
  const variable = resolvers.variable(target);
  if (variable.ref.ownerId) throw cliError(422, 'VARIABLE_SCOPE_UNSUPPORTED', '事件动作需使用本页变量');
  return variable;
}

function eventValueSource(resolvers: EventResolvers, target: VariableTarget, expected: 'number' | 'string') {
  const variable = runtimeVariable(resolvers, target);
  if (variable.type !== expected) {
    throw cliError(422, 'VARIABLE_BINDING_TYPE_MISMATCH', '事件动作需要匹配类型的本页变量', { expected, actual: variable.type });
  }
  return { sourceType: 'variable', sourceValue: variable.ref.name };
}

function assignmentSource(
  action: Extract<LeafAction, { action: 'set-variable' }>, variable: VariableDefinition,
  resolvers: EventResolvers, fields: EventValueFields,
) {
  if ('value' in action) {
    try {
      validateVariableValue(variable.type, action.value);
    } catch {
      throw cliError(422, 'VARIABLE_BINDING_TYPE_MISMATCH', '事件动作的值与变量类型不一致', { expected: variable.type });
    }
    return { sourceType: 'static', sourceValue: action.value };
  }
  const { source } = action;
  const origin = source.kind === 'page-variable' ? runtimeVariable(resolvers, source.variable) : undefined;
  const field = source.kind === 'event-field' ? source.field : undefined;
  const actual = origin?.type ?? (field ? fields[field] : undefined);
  if (!actual) {
    throw cliError(422, 'EVENT_VALUE_FIELD_UNAVAILABLE', '触发器当前未提供指定的类型化事件字段', { field, availableFields: fields });
  }
  if (actual !== variable.type) {
    throw cliError(422, 'VARIABLE_BINDING_TYPE_MISMATCH', '事件来源类型与目标变量类型不一致', { expected: variable.type, actual });
  }
  return { sourceType: origin ? 'variable' : 'event', sourceValue: origin?.ref.name ?? field, validateVariableType: true,
    ...(field ? { eventFieldType: actual } : {}),
  };
}

function buildAction(action: LeafAction, component: EventResolvers, tools: BlueprintTools, position: BlueprintNode['position'], fields: EventValueFields) {
  switch (action.action) {
    case 'show':
    case 'hide':
    case 'toggle': {
      const node = tools.createActionNode(action.action, position);
      node.data.targetComponents = resolveTargets(component, action.targets).map(({ id }) => id);
      node.data.actionConfig = { animation: { enabled: false } };
      return node;
    }
    case 'play-animation': {
      const node = tools.createActionNode('playAnimation', position);
      node.data.targetComponents = resolveTargets(component, action.targets).map(({ id }) => id);
      node.data.actionConfig = {
        type: action.preset, duration: action.durationMs / 1000, delay: action.delayMs / 1000,
        easing: action.easing, direction: action.direction, iterationCount: action.iterations,
        properties: action.properties ? [...new Set(action.properties)] : ['opacity', 'transform'],
      };
      return node;
    }
    case 'refresh-data': {
      const layer = component.component(action.target);
      if (!pageEventTargetActions(layer).includes(action.action)) {
        throw cliError(422, 'EVENT_ACTION_TARGET_UNAVAILABLE', '刷新动作需要已绑定数据模型或数据接入的图层', { componentId: layer.id });
      }
      const node = tools.createActionNode('requestData', position);
      node.data.targetComponents = [layer.id];
      node.data.actionConfig = { targetParamType: 'parameters', paramMappings: [] };
      return node;
    }
    case 'set-component-text': {
      const layers = resolveTargets(component, action.targets);
      const invalid = layers.find(layer => !pageEventTargetActions(layer).includes(action.action));
      if (invalid) throw cliError(422, 'EVENT_ACTION_TARGET_UNAVAILABLE', '设置文本需要数据集由自身提供的静态文本图层', { componentId: invalid.id });
      const node = tools.createActionNode('setValue', position);
      node.data.targetComponents = layers.map(({ id }) => id);
      const source = 'variable' in action ? eventValueSource(component, action.variable, 'string') : { sourceType: 'static', sourceValue: action.text };
      node.data.actionConfig = { targetType: 'componentValue', sourceMode: 'custom', ...source };
      return node;
    }
    case 'set-variable': {
      const variable = runtimeVariable(component, action.variable);
      const node = tools.createActionNode('setVariable', position);
      node.data.actionConfig = {
        targetType: 'sharedVariable', targetVariableName: variable.ref.name, targetVariableMode: 'value', sourceMode: 'custom',
        ...assignmentSource(action, variable, component, fields),
      };
      return node;
    }
    case 'navigate-page': {
      if (!component.pageExists(action.pageUid)) throw cliError(404, 'RESOURCE_NOT_FOUND', '当前工程内找不到事件跳转页面');
      const node = tools.createActionNode('jumpToInternalPage', position);
      node.data.actionConfig = { linkType: 'internal', pageUid: action.pageUid, openMode: 'self' };
      return node;
    }
    case 'set-display-layer': {
      const node = tools.createActionNode('setDisplayLayer', position);
      node.data.actionConfig = 'variable' in action ? eventValueSource(component, action.variable, 'number') : { sourceType: 'static', sourceValue: action.layer };
      return node;
    }
    case 'show-message': {
      const node = tools.createActionNode('showMessage', position);
      node.data.actionConfig = { message: action.message, type: action.tone ?? 'info', duration: 3000 };
      return node;
    }
    case 'delay': {
      const node = tools.createActionNode('delay', position);
      node.data.actionConfig = { duration: action.milliseconds / 1000 };
      return node;
    }
  }
}

function checkOperand(variable: VariableDefinition, value: BlueprintScalar) {
  try {
    validateVariableValue(variable.type, value);
  } catch {
    throw cliError(422, 'EVENT_CONDITION_TYPE_MISMATCH', '分支比较值与变量类型不一致', { expected: variable.type, variable: variable.ref.name });
  }
}

function controlNode(action: Control, position: BlueprintNode['position'], resolvers: EventResolvers, tools: BlueprintTools) {
  if (action.action === 'if') {
    const { when } = action, variable = runtimeVariable(resolvers, when.variable);
    checkOperand(variable, when.value);
    const ordinal = ['gt', 'gte', 'lt', 'lte'].includes(when.operator);
    if ((ordinal && typeof when.value !== 'number') || (when.operator === 'contains' && typeof when.value !== 'string')) {
      throw cliError(422, 'EVENT_CONDITION_TYPE_MISMATCH', '数值比较需要数字，包含比较需要字符串', { operator: when.operator });
    }
    const node = tools.createConditionNode(position);
    node.data.simpleConditions = [{
      leftType: 'variable', leftValue: variable.ref.name,
      operator: operators[when.operator], comparisonMode: 'typed', rightType: 'static', rightValue: when.value,
    }];
    return { node, branches: [
      { handle: 'true', actions: action.then },
      ...(action.else ? [{ handle: 'false', actions: action.else }] : []),
    ] };
  }
  const variable = runtimeVariable(resolvers, action.variable);
  if (new Set(action.cases.map(item => item.value)).size !== action.cases.length) {
    throw cliError(400, 'INVALID_ARGUMENT', '多路分流的匹配值不能重复');
  }
  const node = tools.createSwitchNode(position);
  node.data.switchVariable = variable.ref.name;
  node.data.switchCases = action.cases.map((item, index) => {
    checkOperand(variable, item.value);
    return { id: tools.createBlueprintId('case'), label: '分支 ' + (index + 1), value: item.value };
  });
  return { node, branches: [
    ...node.data.switchCases.map((item, index) => ({ handle: 'case_' + item.id, actions: action.cases[index].actions })),
    ...(action.default ? [{ handle: 'default', actions: action.default }] : []),
  ] };
}

export function addBlueprintSteps(
  graph: ComponentEventBlueprint, entry: BlueprintNode, actions: CliEventAction[], resolvers: EventResolvers, tools: BlueprintTools, fields: EventValueFields,
) {
  let count = 0;
  let nextRow = graph.nodes.reduce((max, node) => Math.max(max, node.position?.y ?? 0), entry.position.y) + 180;
  const newRow = () => {
    const row = nextRow;
    nextRow += 180;
    return row;
  };
  const connect = (source: BlueprintNode, sourceHandle: string, node: BlueprintNode) => {
    graph.nodes.push(node);
    graph.edges.push({
      id: tools.createBlueprintId('edge'), source: source.id, target: node.id, sourceHandle, targetHandle: 'in',
      kind: 'control', type: 'smoothstep',
    });
  };
  const append = (steps: CliEventAction[], entryNode: BlueprintNode, entryHandle: string, row: number) => {
    let source = entryNode, handle = entryHandle;
    for (const [index, step] of steps.entries()) {
      if (++count > 20) throw cliError(400, 'INVALID_ARGUMENT', '同一事件入口最多配置 20 个动作与分流步骤');
      const position = { x: source.position.x + 300, y: row };
      if (step.action !== 'if' && step.action !== 'switch') {
        const node = buildAction(step, resolvers, tools, position, fields);
        connect(source, handle, node);
        source = node;
        handle = 'out';
        continue;
      }
      const rest = steps.slice(index + 1);
      let sequence: BlueprintNode | undefined;
      if (rest.length > 0) {
        // 条件分支先完成，顺序出口再运行后续步骤，避免把同一后缀编译到每条路径。
        sequence = tools.createSequenceNode(position);
        connect(source, handle, sequence);
        source = sequence;
        handle = 'then_0';
      }
      const control = controlNode(step, { x: source.position.x + 300, y: row }, resolvers, tools);
      connect(source, handle, control.node);
      control.branches.forEach((branch, at) => append(branch.actions, control.node, branch.handle, at === 0 ? row : newRow()));
      if (sequence) append(rest, sequence, 'then_1', newRow());
      return;
    }
  };
  append(actions, entry, 'out', entry.position.y);
}

