import type { AnalysisOption } from './types'

export const analysisDefaults: Omit<AnalysisOption, 'dataset'> = {
  heading: '业务分析', themePreset: 'bi-light', density: 'standard', dataMode: 'pending',
  fields: { entity: 'entity', category: 'category', column: 'column', value: 'value', target: 'target', time: 'time', start: 'start', end: 'end', status: 'status', lower: 'lower', upper: 'upper', cohort: 'cohort', period: 'period', denominator: 'denominator' },
  dimensions: [], metrics: [], labels: {}, aggregate: 'sum', unit: '', timeZone: 'Asia/Shanghai',
  binCount: 8, pageSize: 20, calendarYear: '', intervalMeaning: '', updatedAt: '', staleAfterSeconds: 0,
  showLegend: true, interactionScope: '', filterScope: '', timeScope: '', timeFilter: 'none',
  filterFields: { entity: 'entity', category: 'category', label: 'name', time: 'time', record: 'record' },
  rowKey: '', selectionMode: 'entities', qualityFields: [],
}
