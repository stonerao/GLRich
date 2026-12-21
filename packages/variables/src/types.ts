export type VariableType = 'number' | 'boolean' | 'string' | 'array' | 'object' | 'vector2' | 'vector3'

export type VariableScope = 'project' | 'page' | 'sceneLocal'

export type SourceType = 'static' | 'event' | 'component' | 'pageParam' | 'variable' | 'expression'

export interface VariableRef {
  scope: VariableScope
  name: string
  ownerId?: string
}

export interface VariableDefinition {
  id: string
  ref: VariableRef
  displayName?: string
  groupPath?: string[]
  type: VariableType
  value: unknown
  defaultValue?: unknown
  description?: string
  group?: string
  createdAt?: number
  updatedAt?: number
}

export interface LegacyVariableDefinition {
  id?: string
  name?: string
  displayName?: string
  groupPath?: string[]
  type?: VariableType | string
  value?: unknown
  defaultValue?: unknown
  description?: string
  group?: string
  createdAt?: number
  updatedAt?: number
  scope?: VariableScope
  ownerId?: string
  ref?: Partial<VariableRef>
}

export interface VariableChangeMeta {
  origin: string
  version: number
  timestamp: number
}

export type VariableChangeType = 'upsert' | 'setValue' | 'remove' | 'restore' | 'clear'

export interface VariableChange {
  type: VariableChangeType
  variable?: VariableDefinition
  previous?: VariableDefinition | null
  ref?: VariableRef
  meta: VariableChangeMeta
}

export interface VariableSnapshot {
  schemaVersion: 1
  version: number
  variables: VariableDefinition[]
}

export interface SourceRef {
  type: SourceType
  value?: unknown
  sourceValue?: string
  ref?: VariableRef
  expression?: string
}

export interface ResolveContext {
  runtime?: VariableRuntime
  eventData?: unknown
  components?: unknown[] | Record<string, unknown>
  pageParams?: unknown[] | Record<string, unknown>
  variables?: Record<string, unknown>
  defaultScope?: VariableScope
  defaultOwnerId?: string
  getComponentValue?: (sourceValue: string, context: ResolveContext) => unknown
  getPageParamValue?: (key: string, context: ResolveContext) => unknown
}

export interface VariableRuntime {
  list(scope?: VariableScope, ownerId?: string): VariableDefinition[]
  get(ref: VariableRef): VariableDefinition | null
  getValue(ref: VariableRef): unknown
  setValue(ref: VariableRef, value: unknown, meta?: Partial<VariableChangeMeta>): void
  upsert(definition: VariableDefinition | LegacyVariableDefinition, meta?: Partial<VariableChangeMeta>): VariableDefinition
  remove(ref: VariableRef, meta?: Partial<VariableChangeMeta>): VariableDefinition | null
  clear(meta?: Partial<VariableChangeMeta>): void
  subscribe(listener: (change: VariableChange) => void): () => void
  snapshot(): VariableSnapshot
  restore(snapshot: VariableSnapshot | VariableDefinition[] | LegacyVariableDefinition[] | null | undefined, meta?: Partial<VariableChangeMeta>): void
}
