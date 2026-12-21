import type { LegacyVariableDefinition, VariableDefinition, VariableScope, VariableSnapshot } from './types.js'
import { normalizeVariable, normalizeSnapshot, serializeLegacyVariables } from './serializer.js'

export function migrateLegacyVariables(
  variables: LegacyVariableDefinition[] | VariableDefinition[] | null | undefined,
  options: { scope?: VariableScope; ownerId?: string } = {}
): VariableDefinition[] {
  if (!Array.isArray(variables)) return []
  return variables.map((variable) => normalizeVariable(variable, options))
}

export function migrateEditorW3DProjectVariables(projectData: any): VariableSnapshot {
  const sharedVariables = Array.isArray(projectData?.sharedVariables)
    ? projectData.sharedVariables
    : projectData?.variables
  return normalizeSnapshot(migrateLegacyVariables(sharedVariables, { scope: 'project' }))
}

export function toLegacyEditorW3DVariables(variables: VariableDefinition[]): LegacyVariableDefinition[] {
  return serializeLegacyVariables(variables.filter((variable) => variable.ref.scope === 'project'))
}
