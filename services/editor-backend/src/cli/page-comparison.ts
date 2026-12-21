import { cliComparisonSettingsSchema, type CliDataBinding, type CliPageComparisonOperation } from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { projectRequestHash } from '../projects/project-creation-requests';
import { optionRecord as record, readOptionFields } from './display-fields';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Settings = CliPageComparisonOperation['settings'];
type ComparisonType = 'IndicatorCard' | 'LineCommon';

const { mode: _mode, ...periodProperties } = cliComparisonSettingsSchema.options[1].shape;
const comparisonFields = ['time', 'value', 'entity', 'target', 'year', 'previous'] as const;
const filterFields = ['entity', 'time', 'label', 'category', 'status'] as const;

export const comparisonChannels = [
  { key: 'time', name: '当前时间', type: 'dimension', required: true },
  { key: 'value', name: '当前值', type: 'metric', required: true },
  { key: 'target', name: '目标值', type: 'metric' },
  { key: 'year', name: '去年同期', type: 'metric' },
  { key: 'previous', name: '上期同期', type: 'metric' },
  { key: 'entity', name: '实体标识', type: 'dimension' },
  { key: 'rowKey', name: '唯一记录标识', type: 'dimension' },
  { key: 'label', name: '筛选标签', type: 'dimension' },
  { key: 'category', name: '筛选分类', type: 'dimension' },
  { key: 'status', name: '筛选状态', type: 'dimension' },
  { key: 'qualityFields', name: '缺测检查字段', type: 'dimension', multiple: true },
];

export function supportsComparison(type: string): type is ComparisonType {
  return type === 'IndicatorCard' || type === 'LineCommon';
}

export function isPeriodComparison(type: string, component: DataRecord) {
  return supportsComparison(type) && record(component.option).comparisonMode === 'period';
}

export function comparisonSourceIssue(component: DataRecord) {
  const request = record(component.request), variableBindings = record(component.variableBindings);
  if (variableBindings.dataset || component.filter || record(request.dataTransformConfig).enabled === true) {
    return '完整结果分析使用来源字段，请先解除数据集覆盖或数据转换';
  }
}

const firstField = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

export function periodFields(component: DataRecord, channels: CliDataBinding['channels']) {
  const fields = Object.fromEntries(comparisonFields.map(key => [key, firstField(channels[key])]));
  const filters = Object.fromEntries(filterFields.map(key => [key, firstField(channels[key])]));
  const rowKey = firstField(channels.rowKey), quality = channels.qualityFields;
  if (record(component.option).selectionMode === 'records' && !rowKey) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '记录选择模式需要唯一记录字段', { channel: 'rowKey' });
  }
  return { fields, filterFields: filters, rowKey, qualityFields: Array.isArray(quality) ? quality : quality ? [quality] : [] };
}

function currentComparisonBinding(component: DataRecord) {
  const request = record(component.request), mode = Number(request.requestDataType ?? 0);
  const model = record(request.dataModelConfig), fixed = record(record(request.dataAccessConfig).fixedBinding);
  const channels = record(mode === 3 ? model.encodeMapping : fixed.encodeMapping);
  return mode !== 0 && (Boolean(channels.time && channels.value) || record(component.option).dataMode === 'bound');
}

export function comparisonSummary(type: ComparisonType, option: DataRecord) {
  if (option.comparisonMode !== 'period') return { mode: 'legacy' as const };
  const source: DataRecord = { ...defaults[type].option, ...option };
  return { mode: 'period' as const, ...readOptionFields(periodProperties, source),
    fields: readOptionFields(Object.fromEntries(comparisonFields.map(key => [key, null])), record(source.fields)),
    filterFields: readOptionFields(Object.fromEntries(filterFields.map(key => [key, null])), record(source.filterFields)),
    rowKey: source.rowKey, qualityFields: Array.isArray(source.qualityFields) ? source.qualityFields : [],
  };
}

function patchComparison(component: DataRecord, settings: Settings) {
  const option = record(component.option);
  if (settings.mode === 'legacy') {
    if (option.comparisonMode !== 'period') return option;
    if (currentComparisonBinding(component)) {
      throw cliError(409, 'DATA_BINDING_CHANGED', '请先解除当前周期数据绑定，再返回常规模式');
    }
    return { ...option, comparisonMode: settings.mode };
  }
  const { mode, ...patch } = settings;
  const active = option.comparisonMode === 'period';
  const next = { ...option, ...(!active ? { dataMode: 'pending' } : {}), ...patch, comparisonMode: mode };
  if (active && next.dataMode === 'bound' && patch.selectionMode === 'records' && !option.rowKey) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '记录选择模式需要唯一记录字段', { channel: 'rowKey' });
  }
  return next;
}

export type PageComparisonChange = {
  kind: 'page-comparison'; id: string; type: ComparisonType; beforeHash: string; settings: Settings;
  previous: ReturnType<typeof comparisonSummary>; next: ReturnType<typeof comparisonSummary>;
};

export function planPageComparison(id: string, type: string, component: DataRecord, settings: Settings): PageComparisonChange | undefined {
  if (!supportsComparison(type)) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '当前组件未开放周期对比配置');
  const option = record(component.option), next = patchComparison(component, settings);
  const beforeHash = projectRequestHash([option, component.request]);
  if (projectRequestHash([next, component.request]) === beforeHash) return;
  component.option = next;
  return { kind: 'page-comparison', id, type, beforeHash, settings,
    previous: comparisonSummary(type, option), next: comparisonSummary(type, next) };
}

export function applyPageComparison(component: DataRecord, change: PageComparisonChange) {
  if (projectRequestHash([record(component.option), component.request]) !== change.beforeHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '周期对比配置已变化，请重新预检');
  }
  component.option = patchComparison(component, change.settings);
}
