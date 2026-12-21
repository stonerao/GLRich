import type { CliSceneVariableOperation } from '@w3d/contracts/schemas';
import {
  authorVariables, getDefaultValue, normalizeVariable, removeAuthorVariable, renameW3DVariableReferences,
  upsertAuthorVariable, validateVariableValue, VariableReferenceLockedError, type AuthorVariable, type VariableDefinition,
} from '@w3d/variables';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readPageVariableDefinitions, resolvePageVariable } from './page-variables';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type SceneVariableMutation = Exclude<CliSceneVariableOperation, { op: 'scene.component.bind-variable' }>;
type SceneVariableBinding = NonNullable<Extract<CliSceneVariableOperation, { op: 'scene.component.bind-variable' }>['variable']>;
export type SceneVariableContext = { raw: unknown; aliases?: ReadonlyMap<string, string> };
export type SceneVariableStep =
  | { kind: 'variable-save'; value: ReturnType<typeof fields>; id: string; at: number; adding: boolean }
  | { kind: 'variable-remove'; id: string };
export type SceneVariableDiff = {
  id: string; operation: SceneVariableMutation['op']; ref?: string; fields: string[];
  previous: ReturnType<typeof label> | null; next: ReturnType<typeof label> | null;
};

function label({ id, name, type, group }: AuthorVariable) {
  return { id, name, type, group: typeof group === 'string' ? group : undefined };
}

export function listSceneVariables(document: DataRecord, parent: unknown, includeValues: boolean) {
  const page = readPageVariableDefinitions(parent);
  const pageNames = new Set(page.map(item => item.ref.name));
  const scene = authorVariables(document);
  const rows = (variables: AuthorVariable[], scope: 'scene' | 'page') => variables.map(variable => ({
    ...label(variable), scope, shadowed: scope === 'scene' && pageNames.has(variable.name),
    description: typeof variable.description === 'string' ? variable.description : undefined,
    ...(includeValues ? { value: variable.value, defaultValue: variable.defaultValue } : {}),
  }));
  return [
    ...rows(scene, 'scene'),
    ...rows(page.map(variable => ({ ...variable, name: variable.ref.name, defaultValue: variable.defaultValue })), 'page'),
  ];
}

function lookup(document: DataRecord, target: SceneVariableBinding['target'], aliases: ReadonlyMap<string, string>) {
  const matches = authorVariables(document).filter(item => 'name' in target ? item.name === target.name
    : item.id === ('id' in target ? target.id : aliases.get(target.ref)));
  if (matches.length > 1) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '请从候选场景变量中选择目标', { candidates: matches.slice(0, 50).map(label) });
  }
  if (!matches[0]) throw cliError(404, 'RESOURCE_NOT_FOUND', '场景内找不到目标变量');
  return matches[0];
}

export function resolveSceneBinding(
  document: DataRecord, binding: SceneVariableBinding, aliases: ReadonlyMap<string, string>,
  parent: SceneVariableContext | undefined,
) {
  if (binding.scope === 'page') {
    if (!parent) throw cliError(422, 'PAGE_VARIABLE_UNAVAILABLE', '独立场景没有父页面变量');
    const variable = resolvePageVariable({ editCanvasConfig: { variables: parent.raw } }, binding.target, parent.aliases ?? new Map());
    return { name: variable.ref.name, type: variable.type };
  }
  const variable = lookup(document, binding.target, aliases);
  if (readPageVariableDefinitions(parent?.raw).some(item => item.ref.name === variable.name)) {
    throw cliError(409, 'SCENE_VARIABLE_SHADOWED', '该名称在此场景中优先解析为页面变量', { name: variable.name });
  }
  if (authorVariables(document).some(item => item.name === variable.name && item.id !== variable.id)) {
    throw cliError(409, 'TARGET_AMBIGUOUS', '多个场景变量共用同一运行时名称，请先改名');
  }
  return variable;
}

function fields(variable: AuthorVariable) {
  const { name, type, value, defaultValue, group, description } = variable;
  return { name, type, value, defaultValue, group: group || '默认', description: description || '' };
}

function assertUnused(document: DataRecord, previous: AuthorVariable, page: VariableDefinition[]) {
  if (page.some(item => item.ref.name === previous.name)) return;
  try {
    if (!renameW3DVariableReferences(structuredClone(document), previous.name, randomUUID())) return;
  } catch (error) {
    if (!(error instanceof VariableReferenceLockedError)) throw error;
  }
  throw cliError(409, 'SCENE_VARIABLE_IN_USE', '场景仍有此变量的引用，请先解除引用', { name: previous.name });
}

export function planSceneVariable(
  document: DataRecord, operation: SceneVariableMutation, aliases: Map<string, string>, parent: unknown,
): { step: SceneVariableStep; difference: SceneVariableDiff } | undefined {
  const previous = operation.op === 'scene.variable.add' ? undefined : lookup(document, operation.target, aliases);
  if (operation.op === 'scene.variable.remove') {
    assertUnused(document, previous!, readPageVariableDefinitions(parent));
    const { id } = previous!;
    return { step: { kind: 'variable-remove', id }, difference: { id, operation: operation.op, previous: label(previous!), next: null, fields: [] } };
  }
  const patch: Partial<ReturnType<typeof fields>> = operation.op === 'scene.variable.add' ? operation : operation.op === 'scene.variable.update'
    ? operation.patch : { value: previous!.defaultValue };
  const type = patch.type ?? previous!.type;
  const typeChanged = type !== previous?.type;
  const at = Date.now(), id = previous?.id ?? randomUUID();
  const defaultValue = patch.defaultValue !== undefined ? patch.defaultValue : typeChanged ? getDefaultValue(type) : previous?.defaultValue;
  const value = normalizeVariable({
    id, name: patch.name ?? previous!.name, type, defaultValue,
    value: patch.value !== undefined ? patch.value : typeChanged ? defaultValue : previous?.value,
    group: typeof patch.group === 'string' ? patch.group : typeof previous?.group === 'string' ? previous.group : undefined,
    description: typeof patch.description === 'string' ? patch.description : typeof previous?.description === 'string' ? previous.description : undefined,
  });
  try {
    validateVariableValue(value.type, value.value);
    validateVariableValue(value.type, value.defaultValue);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw cliError(422, 'SCENE_VARIABLE_INVALID', error.message);
  }
  const next = { ...value, name: value.ref.name, defaultValue: value.defaultValue };
  const originalFields = previous && fields(previous), nextFields = fields(next);
  const changedFields = (Object.keys(nextFields) as (keyof typeof nextFields)[])
    .filter(field => !originalFields || !isDeepStrictEqual(originalFields[field], nextFields[field]));
  if (!changedFields.length) return;
  const ref = operation.op === 'scene.variable.add' ? operation.ref : undefined;
  if (ref) {
    if (aliases.has(ref)) throw cliError(400, 'INVALID_ARGUMENT', '场景批内变量引用名称重复');
    aliases.set(ref, id);
  }
  return {
    step: { kind: 'variable-save', value: nextFields, id, at, adding: previous === undefined },
    difference: { id, ref, operation: operation.op, previous: previous ? label(previous) : null, next: label(next), fields: changedFields },
  };
}

export function applySceneVariable<Project extends DataRecord>(document: Project, step: SceneVariableStep, parent: unknown) {
  const page = step.kind === 'variable-save' ? readPageVariableDefinitions(parent) : [];
  try {
    if (step.kind === 'variable-remove') return removeAuthorVariable(document, step.id);
    return upsertAuthorVariable(document, step.value, step.adding ? undefined : step.id,
      page, { at: step.at, newId: step.id });
  } catch (error) {
    if (error instanceof VariableReferenceLockedError) throw cliError(409, 'COMPONENT_LOCKED', error.message);
    if (!(error instanceof Error)) throw error;
    throw cliError(422, 'SCENE_VARIABLE_INVALID', error.message);
  }
}
