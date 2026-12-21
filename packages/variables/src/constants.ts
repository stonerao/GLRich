import type { VariableType } from './types.js'

export const VARIABLE_TYPES: Record<string, VariableType> = {
  NUMBER: 'number',
  BOOLEAN: 'boolean',
  STRING: 'string',
  ARRAY: 'array',
  OBJECT: 'object',
  VECTOR2: 'vector2',
  VECTOR3: 'vector3'
}

export const VARIABLE_TYPE_DEFAULTS: Record<VariableType, unknown> = {
  number: 0,
  boolean: false,
  string: '',
  array: [],
  object: {},
  vector2: [0, 0],
  vector3: [0, 0, 0]
}

export const DEFAULT_VARIABLE_SCOPE = 'project'

export const VARIABLE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/
