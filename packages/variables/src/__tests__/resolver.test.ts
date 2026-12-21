import { describe, expect, it } from 'vitest'
import { createVariableRuntime } from '../runtime'
import { resolveSource } from '../resolver'

describe('resolveSource', () => {
  it('resolves static, event, component, pageParam and variable sources', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'deviceId', type: 'string', value: 'D-1', scope: 'page' })

    const context = {
      runtime,
      eventData: { value: 12, payload: { name: 'pump' } },
      components: [{ id: 'c1', option: { value: 'component-value' } }],
      pageParams: [{ key: 'tenant', defaultValue: 't1' }],
      defaultScope: 'page' as const
    }

    expect(resolveSource({ type: 'static', value: 'x' }, context)).toBe('x')
    expect(resolveSource({ type: 'event', sourceValue: 'payload.name' }, context)).toBe('pump')
    expect(resolveSource({ type: 'component', sourceValue: 'c1:option.value' }, context)).toBe('component-value')
    expect(resolveSource({ type: 'pageParam', sourceValue: 'tenant' }, context)).toBe('t1')
    expect(resolveSource({ type: 'variable', sourceValue: 'deviceId' }, context)).toBe('D-1')
  })

  it('evaluates simple expressions without exposing arbitrary identifiers', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'count', type: 'number', value: 3, scope: 'page' })

    const context = {
      runtime,
      eventData: { value: 4 },
      defaultScope: 'page' as const
    }

    expect(resolveSource({ type: 'expression', sourceValue: 'variable.count + event.value' }, context)).toBe(7)
    expect(resolveSource({ type: 'expression', sourceValue: 'window.location.href' }, context)).toBeUndefined()
  })
})
