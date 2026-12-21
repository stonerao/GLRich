import type { CliPageVariableOperation } from '@w3d/contracts/schemas';
import {
  getDefaultValue, normalizeVariable, pageVariableGroupPath, pageVariableName, readVariableDefinitions, renamePageVariableReferences, saveVariableDefinition,
  VariableReferenceLockedError, type PageVariableDocument, type VariableDefinition, type VariableRef, type VariableType,
} from '@w3d/variables';
import { randomUUID } from 'node:crypto';
import { projectRequestHash } from '../projects/project-creation-requests';
import { assertNoEventValueVariableReferences } from './page-events';
import type { BlueprintTools } from './page-events/steps';
import { cliError } from './protocol';
import { controlValueBinding, matchesControlVariable } from './control-value-binding';

type DataRecord = Record<string, unknown>;
type VariableOperation = Exclude<CliPageVariableOperation, { op: 'page.variable.bind' }>;
type VariableTarget = Exclude<VariableOperation, { op: 'page.variable.add' }>['target'];
type BindingTarget = Extract<CliPageVariableOperation, { op: 'page.variable.bind' }>['target'];
type BindingStep = { field: BindingTarget['field']; componentId?: string; alternateField?: string; variable: VariableRef | null };
type VariableStep =
  | { kind: 'save'; value: VariableDefinition; previousId?: string; at: number }
  | { kind: 'remove'; id: string }
  | ({ kind: 'bind' } & BindingStep);
type VariableLabel = { id: string; name: string; type: VariableDefinition['type']; group?: string; referenceName?: string };
type VariableDifference =
  | { previous: VariableLabel | null; next: VariableLabel | null; fields: string[] }
  | { target: { field: BindingTarget['field']; componentId?: string }; previous: ReturnType<typeof bindingSource>; next: ReturnType<typeof bindingSource> };
type VariableEffects = { canvasChanged: boolean; componentIds: string[] };
export type PageVariableChange = {
  kind: 'page-variable'; id: string; operation: CliPageVariableOperation['op']; step: VariableStep;
  previousHash: string; nextHash: string; difference: VariableDifference; effects: VariableEffects;
};

const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function readPageVariableDefinitions(input: unknown) {
  try {
    return readVariableDefinitions(input).filter(item => item.ref.scope === 'page');
  } catch {
    throw cliError(409, 'PAGE_VARIABLE_INVALID', '页面含有无法识别的变量定义，请在编辑器中检查');
  }
}

function lookup(variables: VariableDefinition[], target: VariableTarget, aliases: ReadonlyMap<string, string>) {
  const matches = 'name' in target ? variables.filter(item => pageVariableName(item) === target.name || item.ref.name === target.name)
    : variables.filter(item => item.id === ('id' in target ? target.id : aliases.get(target.ref)));
  if (matches.length > 1) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '请从候选页面变量中选择一个', { candidates: matches.slice(0, 50).map(variableLabel) });
  }
  if (!matches[0]) throw cliError(404, 'RESOURCE_NOT_FOUND', '页面内找不到目标变量');
  return matches[0];
}

function variableLabel(variable: VariableDefinition): VariableLabel {
  const { id, ref, type, group } = variable, name = pageVariableName(variable);
  return { id, name, type, group, ...(name !== ref.name ? { referenceName: ref.name } : {}) };
}

function bindingSource(value: unknown) {
  const source = record(value);
  if (typeof source.type !== 'string') return null;
  const ref = record(source.ref);
  if (source.type !== 'variable') return { type: source.type };
  const raw = source.sourceValue ?? source.value;
  const name = typeof ref.name === 'string' ? ref.name : typeof raw === 'string' ? raw.split(':').at(-1) : undefined;
  return {
    type: source.type,
    ...((typeof name === 'string' && /^[a-zA-Z_][a-zA-Z0-9_]{0,49}$/.test(name)) ? { name } : {}),
  };
}

export function pageVariableBindings(owner: DataRecord) {
  return Object.entries(record(owner.variableBindings)).flatMap(([field, value]) => {
    const binding = bindingSource(value);
    return binding ? [{ field, ...binding }] : [];
  });
}

export function listPageVariables(document: DataRecord, includeValues: boolean) {
  const canvas = record(document.editCanvasConfig);
  const variables = readPageVariableDefinitions(canvas.variables).map(variable => ({
    ...variableLabel(variable), description: variable.description,
    ...(includeValues ? { value: variable.value, defaultValue: variable.defaultValue } : {}),
  }));
  return { variables, canvasBindings: pageVariableBindings(canvas) };
}

export function resolvePageVariable(document: DataRecord, target: VariableTarget, aliases: ReadonlyMap<string, string>) {
  const definitions = readPageVariableDefinitions(record(document.editCanvasConfig).variables);
  const variable = lookup(definitions, target, aliases);
  if (definitions.some(item => item !== variable && item.ref.name === variable.ref.name && item.ref.ownerId === variable.ref.ownerId)) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '多个变量共用同一运行时引用，请先改名');
  }
  return variable;
}

function componentById(nodes: unknown[], id: string): DataRecord | undefined {
  for (const raw of nodes) {
    const component = record(raw);
    if (component.id === id) return component;
    for (const children of [component.groupList, component.childrenList]) {
      if (!Array.isArray(children)) continue;
      const found = componentById(children, id);
      if (found) return found;
    }
  }
}

function bindingOwner(draft: PageVariableDocument, componentId?: string) {
  if (componentId === undefined) return draft.editCanvasConfig;
  const component = componentById(draft.componentList, componentId);
  if (!component) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '绑定的组件已变化，请重新预检');
  return component;
}

function perform(draft: PageVariableDocument, step: VariableStep): VariableEffects {
  const canvas = draft.editCanvasConfig;
  if (step.kind === 'bind') {
    const owner = bindingOwner(draft, step.componentId);
    const bindings = { ...record(owner.variableBindings) };
    if (step.alternateField) delete bindings[step.alternateField];
    if (step.variable) bindings[step.field] = { type: 'variable', sourceValue: step.variable.name, ref: step.variable };
    else delete bindings[step.field];
    owner.variableBindings = bindings;
    return { canvasChanged: step.componentId === undefined, componentIds: step.componentId ? [step.componentId] : [] };
  }
  const definitions = readVariableDefinitions(canvas.variables);
  if (step.kind === 'remove') {
    const index = definitions.findIndex(item => item.id === step.id);
    canvas.variables = (canvas.variables as unknown[]).filter((_, i) => i !== index);
    return { canvasChanged: false, componentIds: [] };
  }
  const index = definitions.findIndex(item => item.id === step.previousId);
  const previous = definitions[index];
  try {
    const saved = saveVariableDefinition(canvas.variables, step.value, step.previousId, step.at);
    const effects = previous ? renamePageVariableReferences(draft, previous.ref, readVariableDefinitions(saved)[index].ref) : { canvasChanged: false, componentIds: [] };
    canvas.variables = saved;
    return effects;
  } catch (error) {
    if (error instanceof VariableReferenceLockedError) throw cliError(409, 'COMPONENT_LOCKED', error.message);
    if (!(error instanceof Error)) throw error;
    throw cliError(422, 'PAGE_VARIABLE_INVALID', error.message);
  }
}

function draftFor(document: DataRecord): PageVariableDocument {
  return { editCanvasConfig: record(document.editCanvasConfig), componentList: document.componentList as unknown[] };
}

function variableFields(variable: VariableDefinition) {
  const { type, group, description, value, defaultValue } = variable;
  return { name: pageVariableName(variable), type, group, description, value, defaultValue };
}

function definitionStep(operation: VariableOperation, variables: VariableDefinition[], aliases: Map<string, string>) {
  const previous = operation.op === 'page.variable.add' ? undefined : lookup(variables, operation.target, aliases);
  if (operation.op === 'page.variable.remove') {
    return {
      id: previous!.id, step: { kind: 'remove', id: previous!.id } as const,
      difference: { previous: variableLabel(previous!), next: null, fields: [] },
    };
  }
  const patch: Partial<ReturnType<typeof variableFields>> = operation.op === 'page.variable.add' ? operation : operation.op === 'page.variable.update'
    ? operation.patch : { value: previous!.defaultValue };
  const type = patch.type ?? previous!.type;
  const typeChanged = type !== previous?.type;
  const at = Date.now();
  const defaultValue = patch.defaultValue !== undefined ? patch.defaultValue : typeChanged ? getDefaultValue(type) : previous?.defaultValue;
  const name = patch.name ?? pageVariableName(previous!);
  const group = patch.group ?? previous?.group;
  const groupPath = patch.group === undefined || group === previous?.group ? previous?.groupPath : undefined;
  const keepReference = previous && (previous.displayName !== undefined || pageVariableGroupPath(previous).length || (group && group !== '默认'));
  const referenceName = keepReference ? previous.ref.name : name;
  const value = normalizeVariable({
    id: previous?.id ?? randomUUID(),
    ref: { scope: 'page', ownerId: previous?.ref.ownerId, name: referenceName },
    displayName: name === referenceName ? undefined : name,
    type, defaultValue, value: patch.value !== undefined ? patch.value : typeChanged ? defaultValue : previous?.value,
    group, groupPath, description: patch.description ?? previous?.description,
    createdAt: previous?.createdAt ?? at, updatedAt: at,
  });
  const original = previous ? variableFields(previous) : undefined, next = variableFields(value);
  const fields = (Object.keys(next) as (keyof typeof next)[]).filter(field => !original || projectRequestHash(original[field] ?? null) !== projectRequestHash(next[field] ?? null));
  if (!fields.length) return;
  if (operation.op === 'page.variable.add' && operation.ref) {
    if (aliases.has(operation.ref)) throw cliError(400, 'INVALID_ARGUMENT', '批内变量引用名称重复');
    aliases.set(operation.ref, value.id);
  }
  return {
    id: value.id, step: { kind: 'save', value, previousId: previous?.id, at } as const,
    difference: { previous: previous ? variableLabel(previous) : null, next: variableLabel(value), fields },
  };
}

export function planPageVariableChange(document: DataRecord, operation: CliPageVariableOperation, aliases: Map<string, string>, componentId?: string,
  eventContext?: { layers: readonly { id: string; component: DataRecord }[]; tools: BlueprintTools }): PageVariableChange | undefined {
  const draft = draftFor(document);
  const variables = readPageVariableDefinitions(draft.editCanvasConfig.variables);
  const planned = operation.op === 'page.variable.bind'
    ? bindingStep(draft, operation, variables, aliases, componentId)
    : definitionStep(operation, variables, aliases);
  if (!planned) return;
  const { step } = planned;
  if (eventContext && step.kind !== 'bind') {
    const previousId = step.kind === 'remove' ? step.id : step.previousId;
    const previous = variables.find(item => item.id === previousId);
    if (previous && (step.kind === 'remove' || previous.type !== step.value.type)) {
      assertControlVariableChange(eventContext.layers, previous.ref, step.kind === 'save' ? step.value.type : undefined);
    }
    if (previous && !previous.ref.ownerId && (step.kind === 'remove' || previous.ref.name !== step.value.ref.name || previous.type !== step.value.type)) {
      assertNoEventValueVariableReferences(eventContext.layers, previous.ref.name, eventContext.tools);
    }
  }
  const previousHash = projectRequestHash(document);
  const effects = perform(draft, planned.step);
  document.editCanvasConfig = draft.editCanvasConfig;
  return { ...planned, kind: 'page-variable', operation: operation.op, previousHash, nextHash: projectRequestHash(document), effects };
}

function assertControlVariableChange(layers: readonly { id: string; component: DataRecord }[], ref: VariableRef, nextType?: VariableType) {
  const componentIds = layers.filter(({ component }) => {
    const control = controlValueBinding(component);
    if (!control || (nextType && control.acceptedTypes.includes(nextType))) return false;
    const bindings = record(component.variableBindings);
    return matchesControlVariable(bindings[control.field] || bindings.value, ref);
  }).slice(0, 50).map(({ id }) => id);
  if (componentIds.length) {
    throw cliError(409, 'PAGE_VARIABLE_IN_USE', '请先解除使用该变量的输入控件绑定', { componentIds });
  }
}

function bindingStep(draft: PageVariableDocument, operation: Extract<CliPageVariableOperation, { op: 'page.variable.bind' }>,
  variables: VariableDefinition[], aliases: ReadonlyMap<string, string>, componentId?: string) {
  const variable = operation.variable ? lookup(variables, operation.variable, aliases) : null;
  const { field } = operation.target;
  if (variable && variables.some(item => item !== variable && item.ref.name === variable.ref.name && item.ref.ownerId === variable.ref.ownerId)) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '多个变量共用同一运行时引用，请先改名');
  }
  const owner = bindingOwner(draft, componentId);
  const control = field === 'value' ? controlValueBinding(owner) : undefined;
  if (field === 'value' && (!control || (variable && !control.acceptedTypes.length))) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该组件当前不支持变量值绑定，请检查控件类型、数据来源及选项值类型');
  }
  const expected = control?.acceptedTypes ?? (field === 'background' || field === 'dataset' ? 'string' : 'number');
  if (variable && !(typeof expected === 'string' ? variable.type === expected : expected.includes(variable.type))) {
    throw cliError(422, 'VARIABLE_BINDING_TYPE_MISMATCH', '变量类型与绑定字段不一致', { expected, actual: variable.type, field });
  }
  const bindings = record(owner.variableBindings);
  const alternateField = control?.field;
  const hasAlternate = alternateField !== undefined && Object.hasOwn(bindings, alternateField);
  const original = (alternateField && bindings[alternateField]) || bindings[field];
  const bound = variable ? { type: 'variable', sourceValue: variable.ref.name, ref: variable.ref } : undefined;
  if (!hasAlternate && projectRequestHash(original ?? null) === projectRequestHash(bound ?? null)) return;
  return {
    id: variable?.id ?? componentId ?? field,
    step: { kind: 'bind', componentId, field, ...(alternateField ? { alternateField } : {}), variable: variable?.ref ?? null } as const,
    difference: { target: { field, componentId }, previous: bindingSource(original), next: bindingSource(bound) },
  };
}

export function applyPageVariableChange(document: DataRecord, change: PageVariableChange) {
  if (projectRequestHash(document) !== change.previousHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '页面变量或引用已变化，请重新预检');
  const draft = draftFor(document);
  perform(draft, change.step);
  document.editCanvasConfig = draft.editCanvasConfig;
  if (projectRequestHash(document) !== change.nextHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '页面变量执行结果已变化，请重新预检');
}
