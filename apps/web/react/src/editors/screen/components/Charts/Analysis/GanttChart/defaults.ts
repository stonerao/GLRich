import type { AnalysisOption } from '../../../../charts/analysis/types';
import { analysisSample } from '../../../../charts/analysis/samples';

export const option: AnalysisOption = {
  ganttFields: { task: 'task', label: 'name', progress: 'progress', resources: 'resources', dependencies: 'dependsOn', actualStart: 'actualStart', actualEnd: 'actualEnd' },
  ganttProgressUnit: 'percent', ganttView: 'tasks', ganttShowActual: true, ganttShowDependencies: true,
  rowKey: 'record', selectionMode: 'records',
  qualityFields: [], filterScope: '', filterFields: { entity: 'entity', category: 'category', status: 'status', time: 'time', start: 'start', end: 'end' },
  heading: '甘特排程图', themePreset: 'bi-light', density: 'standard', dataMode: 'sample',
  dataset: analysisSample('GanttChart'),
  fields: { entity: 'entity', category: 'category', column: 'column', value: 'value', target: 'target', time: 'time', start: 'start', end: 'end', status: 'status', lower: 'lower', upper: 'upper', cohort: 'cohort', period: 'period', denominator: 'denominator' },
  labels: { category: '产线', entity: '实体', name: '设备', value: '指标值', temperature: '温度 (°C)', pressure: '压力 (kPa)' },
  dimensions: [], metrics: [], aggregate: 'sum',
  unit: '', timeZone: 'Asia/Shanghai', binCount: 8, pageSize: 20, calendarYear: '', intervalMeaning: '参考区间',
  updatedAt: '', staleAfterSeconds: 0, showLegend: true, interactionScope: '', timeScope: '', timeFilter: 'none'
};
