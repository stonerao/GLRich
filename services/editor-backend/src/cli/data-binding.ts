import type { CliDataBinding } from '@w3d/contracts/schemas';
import { publicComponentEntries } from '../component-catalog/catalog';
import type { DataModel } from '../data-model/entities/model';
import { projectRequestHash } from '../projects/project-creation-requests';
import { requireModelFields, requireModelParameters } from './data-models';
import { comparisonChannels, comparisonSourceIssue, isPeriodComparison, periodFields } from './page-comparison';
import { isMetricType } from './page-metric-data';
import { requiresTableAnalysisRows, tableAnalysisBindingIssue, tableAnalysisProjection } from './page-table-analysis';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Channel = { key: string; type: string; name: string; multiple?: boolean; required?: boolean };
const bindable = new Set(['LineCommon', 'BarCommon', 'PieCommon', 'TablesBasic']);
const numericTypes = /^(?:TINYINT|SMALLINT|MEDIUMINT|BIGINT|INT(?:2|4|8|16|32|64)?|INTEGER|UINT(?:2|4|8|16|32|64)?|NUMBER|NUMERIC|DECIMAL|DEC|FLOAT(?:4|8)?|DOUBLE|REAL|MONEY|SMALLMONEY|BINARY_FLOAT|BINARY_DOUBLE|SMALLSERIAL|SERIAL|BIGSERIAL)$/;

function record(value: unknown): DataRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
}

export function dataBindingChannels(type: string): Channel[] {
  if (!bindable.has(type) && !isMetricType(type)) return [];
  const channels = publicComponentEntries.find(({ metadata }) => metadata.key === type && !metadata.disabled)?.metadata.visualChannels;
  return Array.isArray(channels)
    ? (channels as Channel[]).map((channel) => type === 'TablesBasic' ? { ...channel, required: true } : channel)
    : [];
}

export function metricBindingIssue(type: string, component: DataRecord) {
  if (!isMetricType(type)) return;
  const option = record(component.option), bindings = record(component.variableBindings);
  if (bindings.dataset || type === 'IndicatorCard' && (bindings.value || bindings.currentValue || Object.hasOwn(option, 'currentValue'))) {
    return '请先解除目标数值的覆盖设置或变量绑定';
  }
}

export function applyBoundVisualData(component: DataRecord, type: string, comparison?: ReturnType<typeof periodFields>, analysisTable = false) {
  const option = record(component.option);
  const managedMode = type === 'TablesBasic' || Object.hasOwn(option, 'dataMode');
  const metric = isMetricType(type);
  if (!managedMode && !metric && !comparison) return;
  const next = { ...option };
  if (managedMode) {
    delete next.tableSourcePaused;
    next.dataMode = 'bound';
  }
  if (comparison) {
    const { fields, filterFields, ...settings } = comparison;
    Object.assign(next, settings, { dataMode: 'bound', fields: { ...record(option.fields), ...fields },
      filterFields: { ...record(option.filterFields), ...filterFields }, dataset: null });
  } else if (metric || analysisTable) next.dataset = null;
  component.option = next;
}

export function dataBindingSummary(component: DataRecord) {
  const request = record(component.request);
  const config = record(request.dataModelConfig);
  if (Number(request.requestDataType) !== 3 || typeof config.modelId !== 'string') return;
  const channels = Object.fromEntries(Object.entries(record(config.encodeMapping)).flatMap<[string, string | string[]]>(([key, value]) => {
    if (typeof value === 'string') return [[key, value]];
    if (Array.isArray(value) && value.every((field) => typeof field === 'string')) return [[key, value]];
    return [];
  }));
  return { modelId: config.modelId, modelName: typeof config.modelName === 'string' ? config.modelName : undefined, channels };
}

type BindingConfig = {
  modelId: string;
  modelName: string;
  modelType: string;
  parameters?: CliDataBinding['parameters'];
  selectFields: string[];
  encodeMapping: CliDataBinding['channels'];
  fieldMapping: { dimensions: string[]; metrics: string[]; series?: string };
};

export type DataBindingChange = {
  kind: 'data-binding';
  id: string;
  type: string;
  beforeHash: string;
  previous?: ReturnType<typeof dataBindingSummary>;
  next: { modelId: string; modelName: string; modelVersion: number; channels: CliDataBinding['channels'] };
  config: BindingConfig;
  comparison?: ReturnType<typeof periodFields>;
  analysisTable?: true;
};

function beforeHash(component: DataRecord, complete: boolean) {
  const request = record(component.request);
  const option = record(component.option);
  return projectRequestHash([request, option.dataMode, option.tableSourcePaused, ...(complete ? [option] : [])]);
}

function currentBinding(request: DataRecord, modelId: string) {
  const config = record(request.dataModelConfig);
  return Number(request.requestDataType) === 3 && config.modelId === modelId ? config : {};
}

function applyConfig(component: DataRecord, type: string, config: BindingConfig, comparison?: ReturnType<typeof periodFields>, analysisTable = false) {
  const request = record(component.request);
  const option = record(component.option);
  const current = currentBinding(request, config.modelId);
  const mapping = record(current.fieldMapping);
  const { dimensions, metrics, series } = config.fieldMapping;
  const mapFields = (kind: 'dimensions' | 'metrics', fields: string[]) => {
    const saved = !comparison && !analysisTable && Array.isArray(mapping[kind]) ? mapping[kind] : [];
    return fields.map((field) => saved.find((entry: unknown) => record(entry).field === field) ?? { field });
  };
  const savedSeries = record(mapping.series);
  const { inactiveDataModelConfig: _inactive, ...retained } = request;
  component.request = {
    ...retained,
    ...(Number(request.requestDataType ?? 0) === 0 && option.dataset !== undefined ? { staticDataset: structuredClone(option.dataset) } : {}),
    requestDataType: 3,
    dataModelConfig: {
      ...current, ...config,
      parameters: { ...record(current.parameters), ...config.parameters },
      ...(comparison || analysisTable ? { completeResult: true } : {}),
      ...(analysisTable ? { analysisTable: true } : {}),
      fieldMapping: {
        dimensions: mapFields('dimensions', dimensions), metrics: mapFields('metrics', metrics),
        ...(series ? { series: savedSeries.field === series ? savedSeries : { field: series } } : {}),
      },
    },
  };
  applyBoundVisualData(component, type, comparison, analysisTable);
}

export function validateVisualChannels(
  type: string, mapping: CliDataBinding['channels'], fieldsOf: (fields: string[]) => ReadonlyMap<string, { dataType?: string | null }>,
  comparison = false,
) {
  const channels: Channel[] = comparison ? comparisonChannels : dataBindingChannels(type);
  if (!channels.length) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该组件未开放 CLI 数据绑定');
  for (const key of Object.keys(mapping)) {
    if (!channels.some((entry) => entry.key === key)) throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '组件没有该绑定通道', { channel: key });
  }
  const selected = (key: string) => {
    const value = mapping[key];
    return Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  };
  const names = channels.flatMap(({ key }) => selected(key));
  const fields = [...new Set(names)];
  const available = fieldsOf(fields);
  if (!comparison && fields.length !== names.length) throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '同一字段只能绑定到一个通道');
  for (const channel of channels) {
    const values = selected(channel.key);
    if (channel.required && values.length === 0 || !channel.multiple && values.length > 1) {
      throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '通道字段数量无效', { channel: channel.key });
    }
    if (channel.type === 'metric' && values.some((field) => {
      const dataType = available.get(field)?.dataType?.trim().toUpperCase().split(/[\s(]/, 1)[0];
      return dataType && !['DIMENSION', 'MEASURE'].includes(dataType) && !numericTypes.test(dataType);
    })) {
      throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '指标通道需要数值字段', { channel: channel.key });
    }
  }
  if (selected('seriesName').length && selected('y').length > 1) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '绑定分组时 Y 轴只支持一个字段');
  }
  const metrics = [...new Set(channels.filter(({ type }) => type === 'metric').flatMap(({ key }) => selected(key)))];
  const dimensions = [...new Set(channels.filter(({ key, type }) => key !== 'seriesName' && type !== 'metric').flatMap(({ key }) => selected(key)))];
  return { fields, fieldMapping: {
    dimensions: dimensions.filter(field => !metrics.includes(field)), metrics,
    series: selected('seriesName')[0],
  } };
}

export function prepareDataBinding(id: string, type: string, component: DataRecord, operation: CliDataBinding, model: DataModel): DataBindingChange | undefined {
  const period = isPeriodComparison(type, component);
  const analysisTable = requiresTableAnalysisRows(type, record(component.option));
  const complete = period || analysisTable;
  const issue = metricBindingIssue(type, component) ?? tableAnalysisBindingIssue(type, component) ?? (complete ? comparisonSourceIssue(component) : undefined);
  if (issue) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', issue);
  const tableFields = analysisTable ? tableAnalysisProjection(component, operation.channels) : undefined;
  if (tableFields) requireModelFields(model, tableFields);
  const { fields, fieldMapping } = tableFields ? { fields: tableFields, fieldMapping: { dimensions: tableFields, metrics: [] } }
    : validateVisualChannels(type, operation.channels, names => requireModelFields(model, names), period);
  const comparison = period ? periodFields(component, operation.channels) : undefined;
  const current = currentBinding(record(component.request), model.id);
  requireModelParameters(model, { ...record(current.parameters), ...operation.parameters });
  const config: BindingConfig = {
    modelId: model.id, modelName: model.modelName, modelType: model.modelType,
    parameters: operation.parameters, selectFields: fields, encodeMapping: analysisTable ? { columns: fields } : operation.channels,
    fieldMapping,
  };
  const before = beforeHash(component, complete);
  const candidate = { ...component };
  applyConfig(candidate, type, config, comparison, analysisTable);
  if (beforeHash(candidate, complete) === before) return;
  return {
    kind: 'data-binding', id, type, beforeHash: before, previous: dataBindingSummary(component),
    next: { modelId: model.id, modelName: model.modelName, modelVersion: model.version, channels: config.encodeMapping },
    config, ...(comparison ? { comparison } : {}), ...(analysisTable ? { analysisTable: true } : {}),
  };
}

export function applyDataBinding(component: DataRecord, change: DataBindingChange) {
  if (beforeHash(component, Boolean(change.comparison || change.analysisTable)) !== change.beforeHash) throw cliError(409, 'DATA_BINDING_CHANGED', '数据绑定已变化，请重新预检');
  applyConfig(component, change.type, change.config, change.comparison, change.analysisTable);
}
