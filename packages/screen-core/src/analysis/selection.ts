import type { AnalysisRow, AnalysisSelection } from './types.js'

export function recordIdentities(rows: AnalysisRow[], field: string) {
  if (!field) return { values: [], error: '记录级联动需要映射唯一记录字段' }
  const values = rows.map(row => row[field])
  if (values.some(value => (typeof value !== 'string' && typeof value !== 'number') || value === '' || (typeof value === 'number' && !Number.isFinite(value)))) return { values: [], error: '记录标识必须是有效字符串或数值，不能缺失' }
  if (new Set(values).size !== values.length) return { values: [], error: '记录标识存在重复，无法准确选择样本' }
  return { values, error: '' }
}

export function filterSelectedRows(rows: AnalysisRow[], entityField: string, rowKey: string, selection: AnalysisSelection | null | undefined, mode: 'records' | 'entities' = 'records') {
  if (mode === 'records' && selection?.recordValues !== undefined) {
    const identities = recordIdentities(rows, rowKey)
    if (identities.error) return { rows: [], error: identities.error }
    const selected = new Set(selection.recordValues)
    return { rows: rows.filter(row => selected.has(row[rowKey])), error: '' }
  }
  const entities = selection?.entityValues ? new Set(selection.entityValues) : null
  return { rows: entities ? rows.filter(row => entities.has(row[entityField])) : rows, error: '' }
}
