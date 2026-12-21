import type { ResolveContext, SourceRef, VariableRef, VariableScope } from './types.js'

function getValueByPath(source: unknown, path: string): unknown {
  if (!path) return source
  if (source == null) return undefined

  const normalizedPath = path.replace(/\[(\d+)\]/g, '.$1')
  return normalizedPath.split('.').filter(Boolean).reduce<unknown>((acc, key) => {
    if (acc == null) return undefined
    return (acc as Record<string, unknown>)[key]
  }, source)
}

function findComponent(components: ResolveContext['components'], componentId: string): unknown {
  if (!components || !componentId) return undefined
  if (Array.isArray(components)) {
    return components.find((item) => (item as { id?: unknown } | null)?.id === componentId)
  }
  return (components as Record<string, unknown>)[componentId]
}

function parseComponentSource(sourceValue: string): { componentId: string; path: string } {
  const colonIndex = sourceValue.indexOf(':')
  if (colonIndex >= 0) {
    return {
      componentId: sourceValue.slice(0, colonIndex),
      path: sourceValue.slice(colonIndex + 1)
    }
  }

  const dotIndex = sourceValue.indexOf('.')
  if (dotIndex >= 0) {
    return {
      componentId: sourceValue.slice(0, dotIndex),
      path: sourceValue.slice(dotIndex + 1)
    }
  }

  return { componentId: sourceValue, path: '' }
}

function resolvePageParam(key: string, context: ResolveContext): unknown {
  if (context.getPageParamValue) return context.getPageParamValue(key, context)
  const pageParams = context.pageParams

  if (Array.isArray(pageParams)) {
    const item = pageParams.find((param) => {
      const entry = param as Record<string, unknown> | null
      return entry?.key === key || entry?.name === key
    }) as Record<string, unknown> | undefined
    if (!item) return undefined
    return item.value ?? item.defaultValue
  }

  if (pageParams && typeof pageParams === 'object') {
    return getValueByPath(pageParams, key)
  }

  if (typeof window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search)
    return urlParams.get(key) ?? undefined
  }

  return undefined
}

function normalizeVariableRef(source: SourceRef, context: ResolveContext): VariableRef | null {
  if (source.ref) return source.ref
  const name = String(source.sourceValue ?? source.value ?? '').trim()
  if (!name) return null

  const [scopeCandidate, ownerOrName, nameCandidate] = name.split(':')
  const scopeValues: VariableScope[] = ['project', 'page', 'sceneLocal']
  if (scopeValues.includes(scopeCandidate as VariableScope) && nameCandidate) {
    return {
      scope: scopeCandidate as VariableScope,
      ownerId: ownerOrName || undefined,
      name: nameCandidate
    }
  }

  return {
    scope: context.defaultScope || 'page',
    ownerId: context.defaultOwnerId,
    name
  }
}

function resolveVariable(source: SourceRef, context: ResolveContext): unknown {
  const ref = normalizeVariableRef(source, context)
  if (!ref) return undefined
  if (context.runtime) return context.runtime.getValue(ref)
  return context.variables?.[ref.name]
}

function evaluateSimpleExpression(expression: string, context: ResolveContext): unknown {
  const trimmed = String(expression || '').trim()
  if (!trimmed) return undefined

  if (/^event\.[a-zA-Z0-9_.[\]]+$/.test(trimmed)) {
    return getValueByPath(context.eventData, trimmed.replace(/^event\./, ''))
  }
  if (/^pageParam\.[a-zA-Z0-9_.[\]]+$/.test(trimmed)) {
    return resolvePageParam(trimmed.replace(/^pageParam\./, ''), context)
  }
  if (/^variable\.[a-zA-Z0-9_]+$/.test(trimmed)) {
    return resolveVariable({ type: 'variable', sourceValue: trimmed.replace(/^variable\./, '') }, context)
  }

  const rewritten = trimmed.replace(/\b(event|pageParam|variable)\.([a-zA-Z_][a-zA-Z0-9_.[\]]*)/g, (_match, scope, path) => {
    let value: unknown
    if (scope === 'event') value = getValueByPath(context.eventData, path)
    if (scope === 'pageParam') value = resolvePageParam(path, context)
    if (scope === 'variable') value = resolveVariable({ type: 'variable', sourceValue: path }, context)
    return JSON.stringify(value)
  })
  const stripped = rewritten
    .replace(/'(?:\\.|[^'])*'|"(?:\\.|[^"])*"|`(?:\\.|[^`])*`/g, '""')
    .replace(/\b(true|false|null|undefined)\b/g, '')

  if (/[a-zA-Z_$]/.test(stripped)) return undefined
  if (!/^[0-9\s+\-*/%().<>=!&|?:,"[\]{}]+$/.test(stripped)) return undefined

  try {
    return new Function(`return (${rewritten})`)()
  } catch {
    return undefined
  }
}

export function resolveSource(source: SourceRef | null | undefined, context: ResolveContext = {}): unknown {
  if (!source) return undefined
  const sourceValue = String(source.sourceValue ?? source.value ?? '')

  switch (source.type) {
    case 'static':
      return source.value !== undefined ? source.value : source.sourceValue
    case 'event':
      return getValueByPath(context.eventData, sourceValue)
    case 'component': {
      if (context.getComponentValue) return context.getComponentValue(sourceValue, context)
      const parsed = parseComponentSource(sourceValue)
      return getValueByPath(findComponent(context.components, parsed.componentId), parsed.path)
    }
    case 'pageParam':
      return resolvePageParam(sourceValue, context)
    case 'variable':
      return resolveVariable(source, context)
    case 'expression':
      return evaluateSimpleExpression(source.expression || sourceValue, context)
    default:
      return undefined
  }
}

export { getValueByPath }
