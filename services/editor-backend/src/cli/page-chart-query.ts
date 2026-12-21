import { biChartQueryFields, resolveBIChartKind, type CliPageChartQueryOperation } from '@w3d/contracts/schemas';
import type { DataAccessAnalysisService } from '../data-access/analysis/service';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { optionRecord as record } from './display-fields';
import { biPageQuerySummary, biSourceHash, prepareBIPageQueries, replaceBIPageSource, validateBIPageQueries, type BIPageBinding } from './page-bi-source';
import type { LayerTools } from './page-structure';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Settings = NonNullable<CliPageChartQueryOperation['settings']>;

export function chartQueryKind(componentType: string) {
  return resolveBIChartKind(componentType, 'pareto');
}

export function chartQueryProjection(option: DataRecord, recordFields: unknown) {
  return [...new Set([
    ...Object.values(record(option.fields)),
    ...Object.values(record(option.filterFields)),
    ...(Array.isArray(option.dimensions) ? option.dimensions : []),
    ...(Array.isArray(recordFields) && recordFields.length ? [option.rowKey, ...recordFields] : []),
  ].filter((field): field is string => typeof field === 'string' && Boolean(field)))];
}

function chartQueryOption(option: DataRecord, settings: Settings): DataRecord {
  const { heading, themePreset, density, unit, timeZone, entityField, timeField, filterScope = '',
    interactionScope = '', timeScope = '', timeFilter = 'none', filterFields = {}, records } = settings;
  return {
    ...option,
    ...(heading !== undefined ? { heading } : {}), ...(themePreset ? { themePreset } : {}),
    ...(density ? { density } : {}), ...(unit !== undefined ? { unit } : {}),
    ...(settings.kind === 'Pareto' ? { analysisMode: 'pareto', paretoThreshold: String(settings.threshold ?? 80) } : {}),
    ...(settings.kind === 'CalendarHeatmap' ? { calendarYear: settings.year ? String(settings.year).padStart(4, '0') : '' } : {}),
    ...(settings.kind === 'Histogram' ? { binCount: settings.binCount } : {}),
    timeZone: timeZone || option.timeZone || 'UTC',
    fields: {
      entity: entityField ?? '', time: timeField ?? '',
      value: 'metric' in settings ? settings.metric ?? '' : '',
      category: 'category' in settings ? settings.category ?? '' : '',
      column: 'column' in settings ? settings.column ?? '' : '',
    },
    dimensions: 'dimensions' in settings ? settings.dimensions : [],
    aggregate: 'aggregate' in settings ? settings.aggregate : 'sum',
    filterFields, filterScope, interactionScope, timeScope, timeFilter,
    intervalRows: false, rowKey: records?.rowKey ?? '', pageSize: records?.pageSize ?? 20,
    selectionMode: records && !entityField ? 'records' : 'entities',
    labels: {},
  };
}

export function chartQuerySummary(type: string, component: DataRecord) {
  const option = record(component.option), query = record(option.biQuery), source = biPageQuerySummary(component);
  const kind = chartQueryKind(type);
  if (!kind || !source) return;
  return {
    ...source, kind, analysisMode: option.analysisMode, heading: option.heading, unit: option.unit,
    timeZone: option.timeZone, filterScope: option.filterScope, filterFields: option.filterFields,
    timeScope: option.timeScope, timeFilter: option.timeFilter, interactionScope: option.interactionScope,
    query: biChartQueryFields(kind, option), entityField: record(option.fields).entity, timeField: record(option.fields).time,
    ...((Array.isArray(query.recordFields) && query.recordFields.length) ? {
      records: { rowKey: option.rowKey, fields: query.recordFields, pageSize: option.pageSize },
    } : {}),
  };
}

export type PageChartQueryChange = {
  kind: 'page-chart-query'; id: string; type: string; beforeHash: string; binding: BIPageBinding | null; settings?: Settings;
  previous: ReturnType<typeof chartQuerySummary>; next: ReturnType<typeof chartQuerySummary>;
};

function write(component: DataRecord, binding: BIPageBinding | null, settings: Settings | undefined, tools: LayerTools) {
  replaceBIPageSource(component, binding, settings?.records?.fields ?? [], 'analysis', tools);
  if (settings) component.option = chartQueryOption(record(component.option), settings);
}

export async function planChartQuery(id: string, type: string, component: DataRecord, operation: CliPageChartQueryOperation,
  access: DataAccess | undefined, service: DataAccessAnalysisService | undefined, tools: LayerTools): Promise<PageChartQueryChange | undefined> {
  const kind = chartQueryKind(type), { dataAccess, settings, parameters } = operation;
  if (!kind || (settings && settings.kind !== kind)) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '分析查询设置与组件类型不匹配');
  }
  const beforeHash = biSourceHash(component), previous = chartQuerySummary(type, component);
  let binding: BIPageBinding | null = null;
  if (dataAccess) {
    if (!settings || !access || !service) throw new Error('Missing authorized analysis source');
    const { records, timeField, timeFilter } = settings;
    if (timeFilter && timeFilter !== 'none' && !timeField) {
      throw cliError(422, 'INVALID_ARGUMENT', '时间筛选需要时间字段');
    }
    const option = chartQueryOption(record(component.option), settings), query = biChartQueryFields(kind, option);
    const { timeZone } = option;
    const prepared = prepareBIPageQueries(access, dataAccess, parameters, [
      { ...query, timeZone },
      ...(records ? [{ kind: 'records', timeZone, fields: records.fields, rowKey: records.rowKey, page: 1, pageSize: 1 }] : []),
    ]);
    const [result] = await validateBIPageQueries(access, prepared.binding, prepared.queries, chartQueryProjection(option, records?.fields), service);
    if (kind === 'Pareto' && result.kind === 'aggregate' && result.aggregate === 'sum' && result.total.rows > 0 &&
        (result.total.valid !== result.total.rows || result.total.min === null || result.total.min < 0)) {
      throw cliError(422, 'DATA_ACCESS_UNAVAILABLE', '帕累托贡献需要完整的非负数值');
    }
    binding = prepared.binding;
  }
  write(component, binding, settings, tools);
  if (biSourceHash(component) === beforeHash) return;
  return { kind: 'page-chart-query', id, type, beforeHash, binding, settings, previous, next: chartQuerySummary(type, component) };
}

export function applyChartQuery(component: DataRecord, change: PageChartQueryChange, tools: LayerTools) {
  if (biSourceHash(component) !== change.beforeHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '分析配置已变化，请重新预检');
  write(component, change.binding, change.settings, tools);
}
