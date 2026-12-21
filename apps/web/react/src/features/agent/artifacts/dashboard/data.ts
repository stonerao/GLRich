import { cloneDeep, get, has, set, RequestDataTypeEnum, publicComponentEntries, type DashboardComponent as CreateComponentType } from './source-adapters'
import type { AgentDashboardDataMode, AgentDashboardDraftComponent } from '@w3d/agent-react/artifacts/dashboard/schema'
import type { MetricContract } from '../../../../editors/screen/charts/analysis/filters/metrics'
import { assertIndependentDashboardBinding, dashboardResourceTypes, dashboardWiringPaths, inheritDashboardResource } from './resources'

type ComponentTree = CreateComponentType & { childrenList?: ComponentTree[]; groupList?: ComponentTree[] }
const periodTypes = new Set(['IndicatorCard', 'LineCommon'])
const analysisModes: Record<string,string[]> = { Sankey: ['energy'], BarLine: ['energy', 'pareto'], Heatmap: ['matrix'], Graph: ['entities'] }
const specialistTypes = new Set(['Sunburst','CalendarHeatmap','ParallelCoordinates','RangeBandChart','CohortMatrix','ContributionTree','GanttChart'])
const engineeringTypes = new Set(['GeofencePanel', 'ProcessDiagram'])
const inheritableTypes = new Set(['PivotTable', 'BulletChart', 'StateTimeline', 'StatusIndicator', 'StatusMatrix', 'ScreenMetricValue', 'Histogram', 'BoxPlot', 'TablesBasic', 'TableScrollBoardPro', 'EventFeed', 'InputsSelect', 'InputsDate', 'SceneTimeController', ...engineeringTypes, ...periodTypes, ...Object.keys(analysisModes), ...specialistTypes])

export function dashboardSourceComponents(items: CreateComponentType[]): CreateComponentType[] {
  return items.flatMap(item => [item, ...dashboardSourceComponents((item as ComponentTree).childrenList || (item as ComponentTree).groupList || [])])
}

export function resolveDashboardScene(items: CreateComponentType[], targetId?: string): CreateComponentType | undefined {
  const matches = dashboardSourceComponents(items).filter(item => item.key === 'W3DEditor' && (!targetId || item.id === targetId))
  if (matches.length > 1) throw new Error(`存在多个三维场景，请明确复用目标：${matches.map(item => item.chartConfig.title).join('、')}`)
  if (targetId && !matches.length) throw new Error('目标三维场景已不存在，请重新生成方案')
  return matches[0]
}

/** 只迁移可信同类型实例的数据所有权，模型不能提供请求配置或改写业务事实。 */
export function inheritDashboardData(
  instance: CreateComponentType,
  component: AgentDashboardDraftComponent,
  sources: CreateComponentType[],
  mode: AgentDashboardDataMode
): boolean {
  if (dashboardResourceTypes.has(component.componentType))
    return inheritDashboardResource(instance, component, sources, mode)
  if (mode === 'sample' || !inheritableTypes.has(component.componentType)) return false
  const period = periodTypes.has(component.componentType)
  if (period && component.option.comparisonMode !== 'period') return false
  const records = component.componentType === 'TablesBasic'
  const scrolling = component.componentType === 'TableScrollBoardPro'
  const metric = component.componentType === 'ScreenMetricValue'
  const dictionary = component.componentType === 'InputsSelect'
  const date = component.componentType === 'InputsDate'
  if (dictionary && component.option.filterQuerySourceId) return false
  const dictionaryField = component.option.filterField || instance.option.filterField
  const analysisMode = analysisModes[component.componentType]
  if (analysisMode && !analysisMode.includes(String(component.option.analysisMode))) return false
  if(metric && !component.option.filterAggregate) return false
  if (records && !['records','detail'].includes(String(component.option.analysisMode))) return false
  const ownedPaths = publicComponentEntries.find(entry => entry.metadata.key === component.componentType)?.capability?.data.ownedPaths || []
  if (!ownedPaths.length || !ownedPaths.includes('option.dataset')) return false
  const metricRef = metric ? (component.option.metricContract as MetricContract | undefined)?.ref : ''
  const domain = component.option.dataDomain
  const eligible = sources.filter(item => item.key === component.componentType && (!domain || item.option.dataDomain === domain) && (!date || ((item.option.rangeMode === 'calendar' || String(item.option.componentInteractEventKey).endsWith('range')) && (!item.option.filterField || item.option.filterField === 'time'))) && (!scrolling || (item.option.selectionMode || 'entities') === (component.option.selectionMode || 'entities')) && (!dictionary || (item.option.biQuery?.enabled === true && !!item.option.biQuery.accessCode && !item.option.filterOptionsFromPage && item.option.filterField === dictionaryField)) && (!period || item.option.comparisonMode === 'period') && (!analysisMode || item.option.analysisMode === component.option.analysisMode) && (!records || (item.option.analysisMode === component.option.analysisMode && (component.option.analysisMode !== 'detail' || (item.option.detailIdentity || 'entity') === (component.option.detailIdentity || 'entity')))) && (!metric || (item.option.filterAggregate===component.option.filterAggregate && (!metricRef || (item.option.metricContract?.ref ? item.option.metricContract.ref === metricRef : item.chartConfig.title === component.name && item.option.unit === component.option.unit)))) && (
    item.option.dataMode === 'bound' || [RequestDataTypeEnum.AJAX, RequestDataTypeEnum.POND, RequestDataTypeEnum.DATA_MODEL, RequestDataTypeEnum.DATA_ACCESS].includes(item.request?.requestDataType)
  ))
  const trusted = engineeringTypes.has(component.componentType) ? eligible.filter(item => item.option.dataMode !== 'sample') : eligible
  const named = trusted.filter(item => item.chartConfig.title === component.name)
  const matches = named.length ? named : trusted
  if (matches.length > 1) throw new Error(`组件「${component.name}」有多个已有数据来源，请明确组件名称：${matches.map(item => item.chartConfig.title).join('、')}`)
  const source = matches[0]
  if (!source) return false
  assertIndependentDashboardBinding(source)
  for (const path of ownedPaths) {
    const pageSelection = path === 'option.selectionMode' && component.option.selectionMode !== undefined
    if (path === 'option.dataMode' || dashboardWiringPaths.has(path) || pageSelection || !has(source, path)) continue
    set(instance, path, cloneDeep(get(source, path)))
  }
  if (date && !has(source, 'option.rangeMode')) instance.option.rangeMode = 'legacy'
  if(ownedPaths.includes('option.qualityFields') && !has(source,'option.qualityFields')) instance.option.qualityFields=[]
  if(scrolling && !has(source,'option.filterFields')) instance.option.filterFields=Object.fromEntries(Object.entries({record:source.option.rowKeyField,entity:source.option.entityField,status:source.option.statusField}).filter(([,value])=>!!value))
  if(specialistTypes.has(component.componentType) && !has(source,'option.labels')) instance.option.labels={}
  if(component.componentType==='CalendarHeatmap' && !has(source,'option.calendarYear')) instance.option.calendarYear=''
  if(component.componentType==='RangeBandChart' && !has(source,'option.intervalMeaning')) instance.option.intervalMeaning='来源区间（含义待声明）'
  if(component.componentType==='GanttChart' && !has(source,'option.ganttFields')) delete instance.option.ganttFields
  if(metric && !has(source,'option.dataTimeField')) instance.option.dataTimeField=source.option.filterFields?.time || ''
  if(metricRef) instance.option.metricContract={...instance.option.metricContract,ref:metricRef}
  if(component.componentType==='StatusIndicator' && (source.option.requireEntitySelection!==true || !has(source,'option.timeField'))) instance.option.timeField=source.option.updatedAtField || ''
  if (source.request) instance.request = cloneDeep(source.request)
  instance.filter = cloneDeep(source.filter)
  // 动态来源仍停留在示例模式时，不能把示例缓存改名成真实数据。
  if (source.option.dataMode === 'sample' || source.option.dataMode === 'pending') instance.option.dataset = null
  if (has(instance.option, 'dataMode')) instance.option.dataMode = 'bound'
  Object.assign(instance, { agentDataSource: { sourceId: source.id, sourceName: source.chartConfig.title } })
  return true
}
