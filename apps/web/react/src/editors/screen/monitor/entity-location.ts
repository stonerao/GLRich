import type { AnalysisRow, AnalysisSelection } from '@w3d/screen-core'
import { entityKey } from './data'
import type { SceneEntitySource } from './scene-adapter'

export interface EntityLocationFields { entity: string; feature: string; sceneEntity: string }

export function resolveEntityLocation(selection: AnalysisSelection | null | undefined, fields: EntityLocationFields, sources: SceneEntitySource[], mode: 'pending' | 'sample' | 'bound', selectionEntityField = fields.entity) {
  if (mode !== 'bound') return { target: null, error: mode === 'sample' ? '示例数据不定位实际场景' : '待接入实体映射' }
  if (selection?.entityValues?.length !== 1) return { target: null, error: '请先选择一个实体' }
  const rows = selection.rows.filter(row => Object.is(row[selectionEntityField], selection.entityValues![0]))
  if (!rows.length || rows.some(row => !Object.hasOwn(row, fields.feature) || !Object.hasOwn(row, fields.sceneEntity))) return { target: null, error: '所选实体尚未映射场景来源和实体引用' }
  const refs = rows.map(row => ({ ref: row[fields.feature], entityRef: row[fields.sceneEntity] }))
  if (refs.some(item => !['string','number'].includes(typeof item.entityRef) || typeof item.entityRef === 'number' && !Number.isFinite(item.entityRef) || item.entityRef === '' || item.entityRef === null || typeof item.ref !== 'string' || !item.ref)) return { target: null, error: '场景映射需要有效来源和实体引用' }
  const target = refs[0]
  if (refs.some(item => !Object.is(item.ref,target.ref) || !Object.is(item.entityRef,target.entityRef))) return { target: null, error: '同一实体有多个场景映射，请明确定位目标' }
  if (sources.filter(source => source.ref === target.ref).length !== 1) return { target: null, error: '场景中没有唯一匹配的实体来源' }
  return { target: { ref: String(target.ref), entityRef: String(target.entityRef) }, error: '' }
}

export function resolveBusinessEntity(rows: AnalysisRow[], fields: EntityLocationFields, feature: string, entityRef: string) {
  const matches = rows.filter(row => row[fields.feature] === feature && row[fields.sceneEntity] !== null && row[fields.sceneEntity] !== undefined && String(row[fields.sceneEntity]) === entityRef)
  const values = [...new Map(matches.map(row=>[entityKey(row[fields.entity]),row[fields.entity]])).values()]
  if (!matches.length) return { rows:[],values:[],error:'' }
  if (values.length !== 1 || entityKey(values[0]) === null) return { rows:[],values:[],error:'同一场景实体映射到多个业务实体，请修正映射' }
  return { rows:matches,values,error:'' }
}
