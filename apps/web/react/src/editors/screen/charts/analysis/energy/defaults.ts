import type { AnalysisOption } from '../types'

export const energyAnalysisDefaults: Omit<AnalysisOption, 'dataset'> = {
  heading: '能源分析', themePreset: 'industrial-dark', density: 'standard', dataMode: 'pending',
  fields: { entity: 'entity', category: 'category', column: 'column', value: 'value', target: 'target', time: 'time', start: 'start', end: 'end', status: 'status', lower: 'lower', upper: 'upper', cohort: 'cohort', period: 'period', denominator: 'cost' },
  dimensions: ['category', 'name'], metrics: [], labels: { value: '能耗', cost: '费用', target: '能耗目标' },
  aggregate: 'sum', unit: 'kWh', secondaryUnit: '元', showTarget: true,
  timeZone: 'Asia/Shanghai', binCount: 8, pageSize: 20, calendarYear: '', intervalMeaning: '', updatedAt: '', staleAfterSeconds: 0,
  showLegend: true, interactionScope: '', filterScope: '', timeScope: '', timeFilter: 'none',
  filterFields: { entity: 'entity', category: 'category', label: 'name', time: 'time', record: 'record' },
  rowKey: 'record', selectionMode: 'records', qualityFields: [],
}
