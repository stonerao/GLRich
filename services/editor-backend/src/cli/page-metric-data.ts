import type { CliPageStaticDataOperation } from '@w3d/contracts/schemas';

type DataRecord = Record<string, unknown>;
type StaticData = CliPageStaticDataOperation['data'];
export type MetricData = Extract<StaticData, { value: number | null } | { ratio: number | null }>;
type MetricType = MetricData['componentType'];
const metricTypes: ReadonlySet<string> = new Set(['Dial', 'Process', 'PieCircle', 'WaterPolo', 'IndicatorCard']);
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function isMetricType(type: string): type is MetricType {
  return metricTypes.has(type);
}

export function supportsMetricLayout(type: MetricType, component: DataRecord) {
  if (type !== 'IndicatorCard') return true;
  const option = record(component.option);
  const model = record(record(component.request).dataModelConfig);
  const metrics = record(model.fieldMapping).metrics;
  return option.comparisonMode !== 'period' && !Object.keys(record(model.encodeMapping)).length &&
    !Object.keys(record(model.fieldAliasMap)).length && !Object.hasOwn(record(option._metricCfgMap), 'value') &&
    !(Array.isArray(metrics) && metrics.some((entry: unknown) => {
      const { field, fieldName, unit, aggregation } = record(entry);
      return (field ?? fieldName) === 'value' && Boolean(unit || record(aggregation).unit);
    }));
}

function numeric(value: unknown) {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

export function metricDataSummary(type: MetricType, option: DataRecord) {
  const dataset = option.dataset;
  if (type === 'IndicatorCard') {
    const source = Array.isArray(dataset) ? dataset : record(dataset).source;
    const first: unknown = Array.isArray(source) ? source[0] : undefined;
    const row = record(first);
    const title = typeof option.name === 'string' && option.name !== '默认标题' ? option.name : row.name ?? option.name;
    const override = Object.hasOwn(option, 'currentValue');
    return { ...(typeof title === 'string' ? { title } : {}), ...(typeof option.unit === 'string' ? { unit: option.unit } : {}),
      ...(!Array.isArray(first) || override ? { value: numeric(override ? option.currentValue : row.value) } : {}),
      ...(!Array.isArray(first) ? { previousValue: numeric(row.previousValue) } : {}) };
  }
  if (dataset !== null && typeof dataset === 'object') return { datasetForm: 'structured' };
  const value = numeric(dataset);
  if (type === 'WaterPolo') {
    const maximum = numeric(option.maxValue);
    const series = record(Array.isArray(option.series) ? option.series[0] : option.series);
    const first: unknown = Array.isArray(series.data) ? series.data[0] : undefined;
    const legacyRatio = numeric(first && typeof first === 'object' ? record(first).value : first);
    const ratio = dataset === undefined ? legacyRatio : value !== null && value > 1 ? value / 100 : value;
    return { ratio, maximum: maximum !== null && maximum > 0 ? maximum : 100 };
  }
  return { value };
}

export function patchMetricData(option: DataRecord, data: MetricData): DataRecord {
  if (data.componentType === 'WaterPolo') return { ...option, dataset: data.ratio };
  if (data.componentType !== 'IndicatorCard') return { ...option, dataset: data.value };
  const { currentValue: _previousOverride, ...next } = option;
  const { title, value, unit, previousValue = null } = data;
  // 由指标卡按本次基准值计算差额、百分比和趋势，旧样例中的比较字段不参与计算。
  return { ...next, name: title, ...(unit === undefined ? {} : { unit }), dataMode: value === null ? 'pending' : 'bound',
    dataset: [{ name: title, value, previousValue }] };
}
