import type {
  LegacyVariableDefinition,
  VariableChange,
  VariableChangeMeta,
  VariableDefinition,
  VariableRef,
  VariableRuntime,
  VariableScope,
  VariableSnapshot
} from './types.js'
import { cloneValue, createVariableKey, normalizeSnapshot, normalizeVariable, serializeVariables } from './serializer.js'

export interface CreateVariableRuntimeOptions {
  initialVariables?: VariableDefinition[] | LegacyVariableDefinition[] | VariableSnapshot
  origin?: string
}

export function createVariableRuntime(options: CreateVariableRuntimeOptions = {}): VariableRuntime {
  const variables = new Map<string, VariableDefinition>()
  const listeners = new Set<(change: VariableChange) => void>()
  let version = 0
  const defaultOrigin = options.origin || 'system'

  const makeKey = (ref: VariableRef) => createVariableKey(ref.scope, ref.ownerId, ref.name)

  const completeMeta = (meta?: Partial<VariableChangeMeta>): VariableChangeMeta => {
    version = Math.max(version + 1, Number(meta?.version || 0))
    return {
      origin: meta?.origin || defaultOrigin,
      version,
      timestamp: meta?.timestamp || Date.now()
    }
  }

  const emit = (change: Omit<VariableChange, 'meta'>, meta?: Partial<VariableChangeMeta>) => {
    const fullChange: VariableChange = {
      ...change,
      meta: completeMeta(meta)
    }
    listeners.forEach((listener) => listener(fullChange))
  }

  const runtime: VariableRuntime = {
    list(scope?: VariableScope, ownerId?: string) {
      return Array.from(variables.values())
        .filter((variable) => (scope ? variable.ref.scope === scope : true))
        .filter((variable) => (ownerId !== undefined ? variable.ref.ownerId === ownerId : true))
        .map((variable) => cloneValue(variable))
    },

    get(ref: VariableRef) {
      const variable = variables.get(makeKey(ref))
      return variable ? cloneValue(variable) : null
    },

    getValue(ref: VariableRef) {
      const variable = variables.get(makeKey(ref))
      return variable ? cloneValue(variable.value) : undefined
    },

    setValue(ref: VariableRef, value: unknown, meta?: Partial<VariableChangeMeta>) {
      const key = makeKey(ref)
      const previous = variables.get(key)
      if (!previous) {
        throw new Error(`变量不存在: ${ref.name}`)
      }
      const next = {
        ...previous,
        value: cloneValue(value),
        updatedAt: Date.now()
      }
      variables.set(key, next)
      emit({ type: 'setValue', variable: cloneValue(next), previous: cloneValue(previous), ref: next.ref }, meta)
    },

    upsert(definition: VariableDefinition | LegacyVariableDefinition, meta?: Partial<VariableChangeMeta>) {
      const normalized = normalizeVariable(definition)
      const key = makeKey(normalized.ref)
      const previous = variables.get(key) || null
      const next = {
        ...normalized,
        createdAt: previous?.createdAt || normalized.createdAt,
        updatedAt: Date.now()
      }
      variables.set(key, next)
      emit({ type: 'upsert', variable: cloneValue(next), previous: cloneValue(previous), ref: next.ref }, meta)
      return cloneValue(next)
    },

    remove(ref: VariableRef, meta?: Partial<VariableChangeMeta>) {
      const key = makeKey(ref)
      const previous = variables.get(key) || null
      if (!previous) return null
      variables.delete(key)
      emit({ type: 'remove', previous: cloneValue(previous), ref }, meta)
      return cloneValue(previous)
    },

    clear(meta?: Partial<VariableChangeMeta>) {
      variables.clear()
      emit({ type: 'clear' }, meta)
    },

    subscribe(listener: (change: VariableChange) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    snapshot() {
      return {
        schemaVersion: 1,
        version,
        variables: serializeVariables(Array.from(variables.values()))
      }
    },

    restore(snapshot, meta?: Partial<VariableChangeMeta>) {
      const normalized = normalizeSnapshot(snapshot)
      variables.clear()
      normalized.variables.forEach((variable) => {
        variables.set(makeKey(variable.ref), variable)
      })
      version = Math.max(version, normalized.version || 0)
      emit({ type: 'restore' }, meta)
    }
  }

  if (options.initialVariables) {
    runtime.restore(options.initialVariables, { origin: defaultOrigin })
  }

  return runtime
}
