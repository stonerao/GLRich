import { cloneDeep, get, has, set, RequestDataTypeEnum, publicComponentEntries, type DashboardComponent as CreateComponentType } from './source-adapters'
import type { AgentDashboardDataMode, AgentDashboardDraftComponent } from '@w3d/agent-react/artifacts/dashboard/schema'

export const dashboardResourceTypes = new Set(['FloorPlanView', 'VideoWall', 'EntityTree', 'SceneToolbar'])
export const dashboardWiringPaths = new Set([
  'option.interactionScope', 'option.filterScope', 'option.timeScope', 'option.timeFilter',
])
const remoteTypes = new Set([
  RequestDataTypeEnum.AJAX, RequestDataTypeEnum.POND,
  RequestDataTypeEnum.DATA_MODEL, RequestDataTypeEnum.DATA_ACCESS
])

export function assertIndependentDashboardBinding(source: CreateComponentType, resource?: unknown) {
  const dependsOnComponent = (value: unknown): boolean => {
    if (!value || typeof value !== 'object') return false
    const record = value as Record<string, unknown>
    return record.valueSource === 'component' ||
      Array.isArray(record.sharedDependencies) && record.sharedDependencies.length > 0 ||
      Object.values(record).some(dependsOnComponent)
  }
  if (dependsOnComponent(source.request) || dependsOnComponent(resource))
    throw new Error(`组件「${source.chartConfig.title}」的数据查询依赖已有筛选组件，请先保留并绑定对应筛选器`)
}

export function inheritDashboardResource(
  instance: CreateComponentType,
  component: AgentDashboardDraftComponent,
  sources: CreateComponentType[],
  mode: AgentDashboardDataMode
): boolean {
  if (mode === 'sample' || !dashboardResourceTypes.has(component.componentType)) return false
  const eligible = sources.filter(source => {
    if (source.key !== component.componentType ||
      component.option.dataDomain && source.option.dataDomain !== component.option.dataDomain) return false
    if (component.componentType === 'SceneToolbar' && (source.option.controlMode || 'general') !== (component.option.controlMode || 'general')) return false
    return source.option.dataMode === 'bound' || source.option.dataMode !== 'sample' && remoteTypes.has(source.request?.requestDataType)
  })
  const named = eligible.filter(source => source.chartConfig.title === component.name)
  const matches = named.length ? named : eligible
  if (matches.length > 1)
    throw new Error(`组件「${component.name}」有多个已有数据来源，请明确组件名称：${matches.map(source => source.chartConfig.title).join('、')}`)
  const source = matches[0]
  if (!source) return false
  const paths = publicComponentEntries.find(entry => entry.metadata.key === component.componentType)!.capability!.data.ownedPaths!
  assertIndependentDashboardBinding(source)
  const link = component.option.linkScene
  for (const path of paths) {
    if (typeof link === 'boolean' && (path === 'option.linkScene' || link === false && path === 'option.sceneRef')) continue
    if (!dashboardWiringPaths.has(path) && has(source, path)) set(instance, path, cloneDeep(get(source, path)))
  }
  instance.option.dataMode = 'bound'
  if (source.option.dataMode !== 'bound') instance.option.dataset = null
  if (source.request) instance.request = cloneDeep(source.request)
  instance.filter = cloneDeep(source.filter)
  if (component.componentType === 'EntityTree' && !has(source, 'option.selectionFields') && source.option.fields?.entity)
    instance.option.selectionFields = { entity: source.option.fields.entity, feature: 'sceneFeature', sceneEntity: 'sceneEntity' }
  if (!has(source, 'option.filterFields') && source.option.fields) {
    const fields = source.option.fields
    instance.option.filterFields = Object.fromEntries(Object.entries({ entity: fields.entity, label: fields.name, category: fields.category, status: fields.status, time: fields.time }).filter(([, value]) => typeof value === 'string' && value))
  }
  Object.assign(instance, { agentDataSource: { sourceId: source.id, sourceName: source.chartConfig.title } })
  return true
}

export function inheritDashboardSceneResource(target: CreateComponentType, source: CreateComponentType) {
  const paths = publicComponentEntries.find(entry => entry.metadata.key === 'W3DEditor')!.capability!.data.ownedPaths!
  for (const path of paths) if (has(source, path)) set(target, path, cloneDeep(get(source, path)))
  if (source.option.projectData)
    Object.assign(target, { agentDataSource: { sourceId: source.id, sourceName: source.chartConfig.title } })
}

export function rebindDashboardResourceScenes(
  built: CreateComponentType[],
  sources: CreateComponentType[],
  reuse?: { source: CreateComponentType; target: CreateComponentType }
) {
  const previous = sources.filter(item => item.key === 'W3DEditor')
  const next = built.filter(item => item.key === 'W3DEditor')
  for (const item of built) {
    const ref = item.option.sceneRef
    if (!Object.hasOwn(item, 'agentDataSource') || !ref) continue
    const matches = previous.filter(scene => scene.id === ref || scene.chartConfig.title === ref)
    if (matches.length > 1) throw new Error(`组件「${item.chartConfig.title}」的场景引用不唯一，请明确目标场景`)
    if (reuse && matches[0]?.id === reuse.source.id) item.option.sceneRef = reuse.target.id
    else if (next.filter(scene => scene.id === ref || scene.chartConfig.title === ref).length !== 1)
      throw new Error(`组件「${item.chartConfig.title}」依赖未保留的三维场景，请生成包含对应场景的页面`)
  }
}

export function remapDashboardPreview(built: CreateComponentType[], createId: () => string) {
  const ids = new Map<string, string>()
  const collect = (items: CreateComponentType[]) => items.forEach(item => {
    ids.set(item.id, createId())
    collect((item as CreateComponentType & { childrenList?: CreateComponentType[]; groupList?: CreateComponentType[] }).childrenList || (item as CreateComponentType & { groupList?: CreateComponentType[] }).groupList || [])
  })
  collect(built)
  const remap = (value: any): any => typeof value === 'string' ? ids.get(value) || value
    : Array.isArray(value) ? value.map(remap)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, remap(child)])) : value
  const preview = remap(built) as CreateComponentType[]
  const restore = (sources: CreateComponentType[], targets: CreateComponentType[]) => sources.forEach((source, index) => {
    const target = targets[index]
    const owned = publicComponentEntries.find(entry => entry.metadata.key === source.key)?.capability?.data.ownedPaths || []
    // 数据、资源和 SDK 内部标识不属于二维组件身份；仅宿主引用继续使用预览 ID。
    for (const path of owned) {
      if (!['childrenList', 'groupList', 'option.sceneRef', 'option.filterQuerySourceId'].includes(path) && has(source, path))
        set(target, path, cloneDeep(get(source, path)))
    }
    if (Object.hasOwn(source, 'agentDataSource')) Object.assign(target, { agentDataSource: cloneDeep(get(source, 'agentDataSource')) })
    for (const key of ['childrenList', 'groupList']) if (Array.isArray(get(source, key))) restore(get(source, key), get(target, key))
  })
  restore(built, preview)
  return preview
}
