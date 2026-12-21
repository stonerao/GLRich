import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { biQueryRequestSchema, type BIQueryRequest } from '@w3d/contracts/schemas';

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item)) : [];
const text = (value: unknown): string | undefined => typeof value === 'string' && value ? value : undefined;
const same = (left: unknown, right: unknown) => isDeepStrictEqual(left, right);
const deny = () => { throw new ForbiddenException('当前发布组件未授权此分析查询'); };

function components(value: unknown): RecordValue[] {
  const document = record(value), result: RecordValue[] = [];
  const visit = (items: unknown[]) => {
    for (const item of items) {
      const component = record(item);
      result.push(component);
      if (Array.isArray(component.groupList)) visit(component.groupList);
      if (Array.isArray(component.childrenList)) visit(component.childrenList);
    }
  };
  visit(Array.isArray(document.componentList) ? document.componentList : Array.isArray(document.components) ? document.components : []);
  return result;
}

function source(component: RecordValue) {
  const option = record(component.option), query = record(option.biQuery);
  if (option.dataMode !== 'bound' || query.enabled !== true) return null;
  const parsed = biQueryRequestSchema.safeParse({ kind: 'aggregate', aggregate: 'count', accessCode: query.accessCode, accessId: query.accessId, params: query.params });
  return parsed.success ? { option, query, accessCode: parsed.data.accessCode, accessId: parsed.data.accessId, params: parsed.data.params, timeZone: text(option.timeZone) || 'UTC' } : null;
}

function filterFields(option: RecordValue, query: RecordValue): string[] {
  const fields = record(option.fields), filters = record(option.filterFields);
  const columns = Array.isArray(option.recordColumns) ? option.recordColumns.map(record).filter((column) => column.visible !== false).map((column) => column.field) : [];
  return [...Object.values(fields), ...Object.values(filters), option.rowKey, ...strings(option.dimensions), ...strings(query.recordFields), ...columns].filter((value): value is string => typeof value === 'string' && Boolean(value));
}

function authorizedParameters(actual: BIQueryRequest['params'], expected: BIQueryRequest['params'], query: RecordValue) {
  const allowed = new Set(strings(query.publicParams));
  const keys = Object.keys(expected);
  if (!same(Object.keys(actual).sort(), keys.slice().sort())) return false;
  return keys.every((key) => allowed.has(key) || same(actual[key], expected[key]));
}

export function authorizePublishedAnalysis(content: unknown, componentId: string, input: unknown): BIQueryRequest {
  const parsed = biQueryRequestSchema.safeParse(input);
  if (!parsed.success) throw new BadRequestException('分析查询格式无效');
  const request = parsed.data, all = components(content), matches = all.filter((component) => component.id === componentId);
  if (matches.length !== 1) return deny();
  const component = matches[0], entry = source(component);
  if (!entry || request.accessCode !== entry.accessCode || request.accessId !== entry.accessId ||
      !authorizedParameters(request.params, entry.params, entry.query) || request.timeZone !== entry.timeZone) return deny();
  const { option, query } = entry, fields = record(option.fields), mapped = record(option.filterFields);
  const key = text(component.key) || text(record(component.chartConfig).key) || '';
  const kind = key === 'BarLine' && option.analysisMode === 'pareto' ? 'Pareto' : key;
  const recordsOnly = kind === 'TablesBasic' && option.analysisMode === 'records';
  const supported = ['PivotTable', 'Sunburst', 'ContributionTree', 'Histogram', 'BoxPlot', 'CalendarHeatmap', 'Pareto'];
  if (!supported.includes(kind) && !recordsOnly && kind !== 'InputsSelect') return deny();
  const allowedFilters = new Set(all.flatMap((candidate) => {
    const other = source(candidate);
    return other && other.accessCode === entry.accessCode && other.timeZone === entry.timeZone && same(other.params, entry.params) && (other.option.filterScope || '') === (option.filterScope || '') ? filterFields(other.option, other.query) : [];
  }));
  if (request.filters.some((filter) => !allowedFilters.has(filter.field) || filter.operator === 'overlap' && !allowedFilters.has(filter.endField))) return deny();
  if (request.kind === 'values') {
    const linked = kind === 'InputsSelect' ? [option] : all.filter((item) => {
      const itemKey = text(item.key) || text(record(item.chartConfig).key), control = record(item.option);
      return itemKey === 'InputsSelect' && control.filterOptionsFromPage === true && control.enabled !== false && control.disabled !== true && !['sample', 'pending'].includes(String(control.dataMode)) && (control.filterScope || '') === (option.filterScope || '') && (!control.filterQuerySourceId || control.filterQuerySourceId === componentId);
    }).map((item) => record(item.option));
    const permitted = linked.some((control) => {
      const selected = String(control.filterField || ''), name = selected === 'record' && kind !== 'InputsSelect' ? option.rowKey || mapped.record : mapped[selected];
      const label = kind === 'InputsSelect' || selected === 'entity' ? text(mapped.label) : undefined;
      return Boolean(selected && selected !== 'time' && name === request.field && request.labelField === label);
    });
    if (!permitted) return deny();
    return request;
  }
  if (kind === 'InputsSelect') return deny();
  if (request.kind === 'records') {
    const columns = recordsOnly && Array.isArray(option.recordColumns) ? option.recordColumns.map(record).filter((column) => column.visible !== false).map((column) => column.field).filter((value): value is string => typeof value === 'string' && Boolean(value)) : strings(query.recordFields);
    const expected = recordsOnly && fields.entity ? [...new Set([...columns, fields.entity])] : columns;
    if (!same(request.fields, expected) || request.rowKey !== option.rowKey || request.orderBy.some((order) => !expected.includes(order.field))) return deny();
    return request;
  }
  if (recordsOnly) return deny();
  if (kind === 'Histogram' && request.kind === 'histogram' && request.metric === fields.value && request.binCount === (option.binCount ?? 12)) return request;
  if (kind === 'BoxPlot' && request.kind === 'boxplot' && request.metric === fields.value && request.category === text(fields.category)) return request;
  if (kind === 'CalendarHeatmap' && request.kind === 'calendar') {
    const year = option.calendarYear ? Number(option.calendarYear) : undefined;
    const metric = option.aggregate === 'count' ? undefined : text(fields.value);
    if (request.timeField === fields.time && request.year === year && request.metric === metric && request.aggregate === option.aggregate) return request;
    return deny();
  }
  if (['PivotTable', 'Sunburst', 'ContributionTree', 'Pareto'].includes(kind) && request.kind === 'aggregate') {
    const dimensions = kind === 'Pareto' ? [fields.category] : strings(option.dimensions);
    const column = kind === 'PivotTable' ? text(fields.column) : undefined;
    const metric = option.aggregate === 'count' ? undefined : text(fields.value);
    if (same(request.dimensions, dimensions) && request.column === column && request.metric === metric && request.aggregate === option.aggregate) return request;
  }
  return deny();
}
