import type { ResolveContext } from './types.js'
import { resolveSource } from './resolver.js'

function stringifyTemplateValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export function interpolateTemplate(text: string, context: ResolveContext = {}): string {
  if (typeof text !== 'string' || !text.includes('{{')) return text

  return text.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_.:-]*)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey || '').trim()
    if (!key) return match

    let value: unknown
    if (key.startsWith('event.')) {
      value = resolveSource({ type: 'event', sourceValue: key.replace(/^event\./, '') }, context)
    } else if (key.startsWith('pageParam.')) {
      value = resolveSource({ type: 'pageParam', sourceValue: key.replace(/^pageParam\./, '') }, context)
    } else if (key.startsWith('variable.')) {
      value = resolveSource({ type: 'variable', sourceValue: key.replace(/^variable\./, '') }, context)
    } else {
      value = resolveSource({ type: 'variable', sourceValue: key }, context)
      if (value === undefined) {
        value = resolveSource({ type: 'pageParam', sourceValue: key }, context)
      }
    }

    return value === undefined ? match : stringifyTemplateValue(value)
  })
}

export function interpolateDeep<T>(target: T, context: ResolveContext = {}): T {
  if (typeof target === 'string') return interpolateTemplate(target, context) as T
  if (Array.isArray(target)) return target.map((item) => interpolateDeep(item, context)) as T
  if (target && typeof target === 'object') {
    const result: Record<string, unknown> = {}
    Object.keys(target as Record<string, unknown>).forEach((key) => {
      result[key] = interpolateDeep((target as Record<string, unknown>)[key], context)
    })
    return result as T
  }
  return target
}
