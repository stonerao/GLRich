import type { LegacyVariableDefinition, VariableDefinition, VariableSnapshot, VariableType } from './types.js'
import { DEFAULT_VARIABLE_SCOPE, VARIABLE_NAME_PATTERN, VARIABLE_TYPE_DEFAULTS } from './constants.js'

export function cloneValue<T>(value: T): T {
  if (value === undefined || value === null) return value
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return value
  }
}

export function isVariableType(type: unknown): type is VariableType {
  return typeof type === 'string' && Object.prototype.hasOwnProperty.call(VARIABLE_TYPE_DEFAULTS, type)
}

export function getDefaultValue(type: VariableType): unknown {
  return cloneValue(VARIABLE_TYPE_DEFAULTS[type])
}

export function validateVariableName(name: unknown): { valid: boolean; message: string } {
  if (!name || typeof name !== 'string') {
    return { valid: false, message: '变量名不能为空' }
  }
  if (!VARIABLE_NAME_PATTERN.test(name)) {
    return { valid: false, message: '变量名只能包含字母、数字和下划线，且不能以数字开头' }
  }
  if (name.length > 50) {
    return { valid: false, message: '变量名长度不能超过 50 个字符' }
  }
  return { valid: true, message: '' }
}

export function createVariableKey(scope: string, ownerId: string | undefined, name: string): string {
  return `${scope || DEFAULT_VARIABLE_SCOPE}:${ownerId || ''}:${name}`
}

export function normalizeVariable(
  input: VariableDefinition | LegacyVariableDefinition,
  fallback?: { scope?: VariableDefinition['ref']['scope']; ownerId?: string }
): VariableDefinition {
  const source = (input || {}) as LegacyVariableDefinition
  const ref = source.ref || {}
  const name = String(ref.name || source.name || '').trim()
  const scope = ref.scope || source.scope || fallback?.scope || DEFAULT_VARIABLE_SCOPE
  const ownerId = ref.ownerId || source.ownerId || fallback?.ownerId
  const type = isVariableType(source.type) ? source.type : 'string'
  const nameValidation = validateVariableName(name)

  if (!nameValidation.valid) {
    throw new Error(nameValidation.message)
  }

  const now = Date.now()
  const defaultValue = source.defaultValue !== undefined ? cloneValue(source.defaultValue) : getDefaultValue(type)

  return {
    id: source.id || `var_${now}_${Math.random().toString(36).slice(2, 8)}`,
    ref: {
      scope,
      ownerId,
      name
    },
    ...(typeof source.displayName === 'string' ? { displayName: source.displayName.trim() } : {}),
    ...(Array.isArray(source.groupPath) && source.groupPath.every(part => typeof part === 'string' && part.trim())
      ? { groupPath: [...source.groupPath] } : {}),
    type,
    value: source.value !== undefined ? cloneValue(source.value) : cloneValue(defaultValue),
    defaultValue,
    description: source.description || '',
    group: source.group || '默认',
    createdAt: source.createdAt || now,
    updatedAt: source.updatedAt || now
  }
}

export function serializeVariables(variables: VariableDefinition[]): VariableDefinition[] {
  return variables.map((variable) => normalizeVariable(cloneValue(variable)))
}

export function serializeLegacyVariables(variables: VariableDefinition[]): LegacyVariableDefinition[] {
  return variables.map((variable) => ({
    id: variable.id,
    name: variable.ref.name,
    ...(variable.displayName !== undefined ? { displayName: variable.displayName } : {}),
    ...(variable.groupPath !== undefined ? { groupPath: [...variable.groupPath] } : {}),
    type: variable.type,
    value: cloneValue(variable.value),
    defaultValue: cloneValue(variable.defaultValue),
    description: variable.description || '',
    group: variable.group || '默认',
    createdAt: variable.createdAt,
    updatedAt: variable.updatedAt,
    scope: variable.ref.scope,
    ownerId: variable.ref.ownerId
  }))
}

export function normalizeSnapshot(
  data: VariableSnapshot | VariableDefinition[] | LegacyVariableDefinition[] | null | undefined
): VariableSnapshot {
  if (!data) {
    return { schemaVersion: 1, version: 0, variables: [] }
  }

  if (Array.isArray(data)) {
    return {
      schemaVersion: 1,
      version: 0,
      variables: data.map((item) => normalizeVariable(item))
    }
  }

  return {
    schemaVersion: 1,
    version: Number(data.version || 0),
    variables: Array.isArray(data.variables) ? data.variables.map((item) => normalizeVariable(item)) : []
  }
}
