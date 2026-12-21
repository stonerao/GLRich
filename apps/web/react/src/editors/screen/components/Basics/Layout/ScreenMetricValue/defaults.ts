import dataJson from './data.json'
import type { InsightFilterFields } from '../../../../charts/analysis/filters/model'
import type { MetricContract } from '../../../../charts/analysis/filters/metrics'
export const option = {
  metricContract: {} as MetricContract, valuePrecision: -1,
  qualityFields:[] as string[],updatedAt:'',useInsightTheme:false,themePreset:'industrial-dark',density:'standard',dataTimeField:'time',timeZone:'Asia/Shanghai',
  filterScope: '', filterFields: {} as InsightFilterFields, filterAggregate: '', filterMeasureField: 'value', filterRunningStates: ['running'], filterKnownStates: ['running', 'idle', 'maintenance', 'alarm', 'offline'], dataMode: 'bound',
  dataset: dataJson,
  title: '总产量',
  value: '0',
  unit: '吨',
  titleField: 'title',
  valueField: 'value',
  unitField: 'unit',
  align: 'left' as 'left' | 'center' | 'right',
  verticalAlign: 'center' as 'top' | 'center' | 'bottom',
  paddingX: 12,
  paddingY: 8,
  gap: 10,
  titleColor: 'rgba(191, 222, 240, 0.78)',
  valueColor: '#e9f7ff',
  unitColor: 'rgba(173, 224, 247, 0.88)',
  titleFontSize: 18,
  valueFontSize: 44,
  unitFontSize: 18,
  titleFontWeight: 500,
  valueFontWeight: 700,
  unitFontWeight: 600,
  titleLetterSpacing: 1,
  valueLetterSpacing: 1,
  unitLetterSpacing: 0
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 320;
value.attr.h = 140;

 return value;
}
