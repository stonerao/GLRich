import { describe, expect, it } from 'vitest'
import { createVariableRuntime } from '../runtime'

describe('createVariableRuntime', () => {
  it('supports CRUD and scope isolation', () => {
    const runtime = createVariableRuntime({ origin: 'test' })

    runtime.upsert({ name: 'status', type: 'string', value: 'page', scope: 'page' })
    runtime.upsert({ name: 'status', type: 'string', value: 'project', scope: 'project' })

    expect(runtime.getValue({ scope: 'page', name: 'status' })).toBe('page')
    expect(runtime.getValue({ scope: 'project', name: 'status' })).toBe('project')

    runtime.setValue({ scope: 'page', name: 'status' }, 'online')
    expect(runtime.getValue({ scope: 'page', name: 'status' })).toBe('online')

    const removed = runtime.remove({ scope: 'project', name: 'status' })
    expect(removed?.ref.scope).toBe('project')
    expect(runtime.getValue({ scope: 'project', name: 'status' })).toBeUndefined()
  })

  it('snapshots and restores variables', () => {
    const runtime = createVariableRuntime()
    runtime.upsert({ name: 'count', type: 'number', value: 2, scope: 'page' })
    const snapshot = runtime.snapshot()

    const restored = createVariableRuntime()
    restored.restore(snapshot)

    expect(restored.getValue({ scope: 'page', name: 'count' })).toBe(2)
  })

  it('notifies subscribers with version metadata', () => {
    const runtime = createVariableRuntime({ origin: 'test' })
    const changes: number[] = []
    runtime.subscribe((change) => changes.push(change.meta.version))

    runtime.upsert({ name: 'enabled', type: 'boolean', value: true, scope: 'page' })
    runtime.setValue({ scope: 'page', name: 'enabled' }, false)

    expect(changes).toEqual([1, 2])
  })
})
