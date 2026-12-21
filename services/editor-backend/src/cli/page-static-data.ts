import type { CliPageStaticDataOperation } from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { projectRequestHash } from '../projects/project-creation-requests';
import { cliError } from './protocol';
import { isMetricType, metricDataSummary, patchMetricData, supportsMetricLayout } from './page-metric-data';

type DataRecord = Record<string, unknown>;
type StaticData = CliPageStaticDataOperation['data'];
const supportedTypes: ReadonlySet<string> = new Set(['BarCommon', 'LineCommon', 'PieCommon', 'TablesBasic']);
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const isReference = (value: unknown) => ['transform', 'fromDatasetId', 'fromDatasetIndex'].some(key => Object.hasOwn(record(value), key));
const isDatasetCollection = (value: unknown) => Array.isArray(value) && value.length > 0 && value.every((item: unknown) => {
  const entry = record(item);
  return !Object.hasOwn(entry, 'value') && (entry.source !== null && typeof entry.source === 'object' || isReference(entry));
});

function isLocalData(type: string, component: DataRecord) {
  const bindings = record(component.variableBindings);
  return Number(record(component.request).requestDataType ?? 0) === 0 && !bindings.dataset &&
    !(type === 'IndicatorCard' && (bindings.value || bindings.currentValue));
}

function currentDimensions(option: DataRecord) {
  return list(record(option.dataset).dimensions);
}

function dimensionKey(column: unknown) {
  if (typeof column === 'string') return column;
  const { key, name } = record(column);
  return typeof key === 'string' ? key : typeof name === 'string' ? name : undefined;
}

function supportsCurrentLayout(type: string, option: DataRecord) {
  if (type === 'TablesBasic') {
    return !['records', 'detail', 'quality'].includes(String(option.analysisMode)) && currentDimensions(option).every(item => {
      const column = record(item);
      return !list(column.children).length && !['selection', 'expand'].includes(String(column.type));
    });
  }
  if (type === 'LineCommon' && option.comparisonMode === 'period') return false;
  const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
  const nativeType = type === 'BarCommon' ? 'bar' : type === 'LineCommon' ? 'line' : 'pie';
  return !isReference(option.dataset) && !isDatasetCollection(option.dataset) && (type !== 'PieCommon' || series.length <= 1) &&
    series.every(item => {
      const entry = record(item);
      return (entry.type === undefined || entry.type === nativeType) && entry.seriesLayoutBy !== 'row' &&
        ['encode', 'datasetId', 'datasetIndex', 'data'].every(key => entry[key] === undefined);
    });
}

function dataSummary(option: DataRecord) {
  const dataset = record(option.dataset);
  const columns = currentDimensions(option).flatMap(column => {
    const key = dimensionKey(column);
    const { title } = record(column);
    return key ? [{ key, ...(typeof title === 'string' ? { title } : {}) }] : [];
  });
  const rows = Array.isArray(option.dataset) ? option.dataset : list(dataset.source);
  const header = dataset.sourceHeader;
  const offset = typeof header === 'number' ? Math.max(0, Math.floor(header)) : header === true ? 1 : 0;
  // 旧的数组行可由渲染器推断表头。CLI 只在能准确计数时返回行数。
  const knownCount = (dataset.source == null || Array.isArray(dataset.source)) &&
    (header != null || Array.isArray(option.dataset) || !Array.isArray(rows[0]));
  return { columns, ...(knownCount ? { rowCount: Math.max(0, rows.length - offset) } : {}),
    ...(knownCount && columns.length ? { sampleRows: rows.slice(offset, offset + 3).map(row => columns.map(({ key }, index) => {
      const value: unknown = Array.isArray(row) ? row[index] : record(row)[key];
      return typeof value === 'number' || typeof value === 'boolean' ? value : typeof value === 'string' ? value.slice(0, 120) : null;
    })) } : {}),
  };
}

export function readPageStaticData(type: string, component: DataRecord) {
  if (!isLocalData(type, component)) return;
  const option = record(component.option);
  if (isMetricType(type)) return supportsMetricLayout(type, component) ? metricDataSummary(type, option) : undefined;
  if (supportedTypes.has(type) && supportsCurrentLayout(type, option)) return dataSummary(option);
}

function patchedOption(option: DataRecord, data: StaticData): DataRecord {
  if (!('rows' in data)) return patchMetricData(option, data);
  const keys = data.componentType === 'TablesBasic' ? data.columns.map(column => column.key) : data.columns;
  if (new Set(keys).size !== keys.length || keys.some(key => ['__proto__', 'constructor', 'prototype'].includes(key))) {
    throw cliError(422, 'STATIC_DATA_COLUMNS_INVALID', '数据列名须唯一且可用');
  }
  const wrongRow = data.rows.findIndex(row => row.length !== keys.length);
  if (wrongRow >= 0) throw cliError(422, 'STATIC_DATA_ROW_WIDTH', '数据行的单元格数量须与列数一致', { row: wrongRow + 1, columns: keys.length });

  const dimensions = currentDimensions(option);
  const next: DataRecord = { ...option };
  const source = data.rows.map(row => Object.fromEntries(keys.map((key, index) => [key, row[index]])));
  const dataset = { ...record(option.dataset), sourceHeader: false, source, dimensions: data.columns as unknown[] };
  if (data.componentType === 'TablesBasic') {
    const existing = new Map(dimensions.map(column => [dimensionKey(column), record(column)]));
    dataset.dimensions = data.columns.map(column => ({ ...existing.get(column.key), ...column }));
    delete next.tableSourcePaused;
  } else if (data.componentType !== 'PieCommon') {
    const current = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    const old = new Map(dimensions.slice(1).map((dimension, index) => [dimensionKey(dimension), current[index]]));
    const standard = defaults[data.componentType].option.series[0];
    next.series = keys.slice(1).map(key => old.get(key) ?? structuredClone(standard));
  }
  if (Object.hasOwn(next, 'dataMode') || data.componentType === 'TablesBasic') next.dataMode = source.length ? 'bound' : 'pending';
  next.dataset = dataset;
  return next;
}

type StaticDataSummary = NonNullable<ReturnType<typeof readPageStaticData>>;
export type PageStaticDataChange = {
  kind: 'page-static-data'; id: string; type: string; previousHash: string;
  data: StaticData; previous: StaticDataSummary; next: StaticDataSummary;
};

export function planPageStaticData(id: string, type: string, component: DataRecord, data: StaticData): PageStaticDataChange | undefined {
  if (type !== data.componentType) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '数据声明的组件类型与目标不一致');
  if (!isLocalData(type, component)) throw cliError(409, 'STATIC_DATA_SOURCE_CONFLICT', '目标仍使用远程数据或变量绑定，请先切换到静态数据');
  const previous = readPageStaticData(type, component);
  if (!previous) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '当前图表模式或表格列结构不支持此静态数据编辑');
  const option = record(component.option), next = patchedOption(option, data);
  if (projectRequestHash(option) === projectRequestHash(next)) return;
  component.option = next;
  return { kind: 'page-static-data', id, type, previousHash: projectRequestHash([component.request, option]), data, previous,
    next: isMetricType(type) ? metricDataSummary(type, next) : dataSummary(next) };
}

export function applyPageStaticData(component: DataRecord, change: PageStaticDataChange) {
  const option = record(component.option);
  if (projectRequestHash([component.request, option]) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '图层数据或数据来源已变化，请重新预检');
  }
  component.option = patchedOption(option, change.data);
}
