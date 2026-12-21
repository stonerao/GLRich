import { describe, expect, it } from 'vitest'
import { createVariableRuntime } from '../runtime'
import { interpolateTemplate, interpolateDeep } from '../template'

describe('template interpolation', () => {
  it('replaces variable and page parameter templates', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'deviceId', type: 'string', value: 'D-9', scope: 'page' })

    const context = {
      runtime,
      pageParams: [{ key: 'tenant', defaultValue: 'main' }],
      defaultScope: 'page' as const
    }

    expect(interpolateTemplate('/api/{{tenant}}/{{deviceId}}', context)).toBe('/api/main/D-9')
  })

  it('keeps missing templates and stringifies objects', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'payload', type: 'object', value: { ok: true }, scope: 'page' })

    expect(interpolateTemplate('{{payload}}/{{missing}}', { runtime, defaultScope: 'page' })).toBe('{"ok":true}/{{missing}}')
  })

  it('interpolates nested objects', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'token', type: 'string', value: 'abc', scope: 'page' })

    expect(interpolateDeep({ Header: { Authorization: 'Bearer {{token}}' } }, { runtime, defaultScope: 'page' })).toEqual({
      Header: { Authorization: 'Bearer abc' }
    })
  })
})
