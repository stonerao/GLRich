import { describe, expect, it } from 'vitest'
import { migrateLegacyVariables, migrateEditorW3DProjectVariables, toLegacyEditorW3DVariables } from '../migration'

describe('variable migration', () => {
  it('migrates legacy editor variables into scoped definitions', () => {
    const variables = migrateLegacyVariables([{ name: 'speed', type: 'number', value: 10 }], { scope: 'project' })

    expect(variables[0].ref).toEqual({ scope: 'project', ownerId: undefined, name: 'speed' })
    expect(variables[0].value).toBe(10)
  })

  it('reads sharedVariables before old variables when migrating projects', () => {
    const snapshot = migrateEditorW3DProjectVariables({
      sharedVariables: [{ name: 'shared', type: 'string', value: 'new' }],
      variables: [{ name: 'old', type: 'string', value: 'old' }]
    })

    expect(snapshot.variables).toHaveLength(1)
    expect(snapshot.variables[0].ref.name).toBe('shared')
  })

  it('converts project variables back to legacy editor shape', () => {
    const variables = migrateLegacyVariables([
      { name: 'projectOnly', type: 'string', value: 'x', scope: 'project' },
      { name: 'pageOnly', type: 'string', value: 'y', scope: 'page' }
    ])

    expect(toLegacyEditorW3DVariables(variables).map((item) => item.name)).toEqual(['projectOnly'])
  })
})
