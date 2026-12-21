import { cliTableAnalysisSettingsSchema, type CliDataBinding, type CliPageTableAnalysisOperation } from '@w3d/contracts/schemas';
import defaults from '../component-catalog/cli-defaults.generated.json';
import { projectRequestHash } from '../projects/project-creation-requests';
import { optionRecord as record, readOptionFields } from './display-fields';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Settings = CliPageTableAnalysisOperation['settings'];
type Columns = NonNullable<Extract<Settings, { mode: 'records' }>['recordColumns']>;
const tableDefaults = defaults.TablesBasic.option;
const modeSchemas = { records: cliTableAnalysisSettingsSchema.options[1], detail: cliTableAnalysisSettingsSchema.options[2], quality: cliTableAnalysisSettingsSchema.options[3] };
const filterFieldNames = ['entity', 'label', 'category', 'status', 'time', 'start', 'end', 'record'];
const fieldName = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const entries = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const selectsRecords = (option: DataRecord) => option.analysisMode === 'detail' ? option.detailIdentity === 'record' : option.selectionMode === 'records';

export function tableAnalysisMode(type: string, option: DataRecord): Settings['mode'] {
  const mode = option.analysisMode;
  return type === 'TablesBasic' && (mode === 'records' || mode === 'detail' || mode === 'quality') ? mode : 'legacy';
}

export function tableAnalysisBindingIssue(type: string, component: DataRecord) {
  const option = record(component.option), mode = tableAnalysisMode(type, option);
  if (mode === 'quality') return '质量表读取同组来源的诊断';
  if (mode === 'records' && record(option.biQuery).enabled) return '当前表格由服务端 BI 查询供数，请使用 configure-table-query 切换来源';
}

export function requiresTableAnalysisRows(type: string, option: DataRecord) {
  const mode = tableAnalysisMode(type, option);
  return mode === 'records' || mode === 'detail';
}

function tableOption(option: DataRecord) {
  return { ...tableDefaults, ...option } as DataRecord;
}

function analysisColumns(option: DataRecord) {
  return entries(option.analysisMode === 'records' ? option.recordColumns : option.detailFields);
}

function referencedFields(option: DataRecord) {
  const { entity, time, start, end } = record(option.fields), filters = record(option.filterFields);
  const resources = option.analysisMode === 'detail' ? entries(option.resourceFields) : [];
  const names = [selectsRecords(option) ? option.rowKey : undefined, entity, time, ...(option.intervalRows ? [start, end] : []),
    ...(option.analysisMode === 'detail' && option.detailIdentity === 'record' ? [option.detailLabelField] : []),
    ...analysisColumns(option).map(column => column.field), ...resources.flatMap(resource => [resource.nameField, resource.urlField]),
    ...(option.filterScope ? filterFieldNames.map(key => filters[key]) : []), ...(Array.isArray(option.qualityFields) ? option.qualityFields : [])];
  return [...new Set(names.map(fieldName).filter(Boolean))];
}

function requireProjection(option: DataRecord) {
  const { entity, time, start, end } = record(option.fields);
  if (!analysisColumns(option).some(column => fieldName(column.field) && column.visible !== false)) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '分析表格需要至少一个可见字段');
  }
  const selectRecords = selectsRecords(option);
  if (!fieldName(selectRecords ? option.rowKey : entity)) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', selectRecords ? '记录选择需要唯一记录字段' : '实体选择需要实体字段');
  }
  if (option.intervalRows && (!fieldName(start) || !fieldName(end))) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '区间筛选需要开始和结束字段');
  }
  if (option.analysisMode === 'detail' && !selectRecords && !fieldName(time)) {
    throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '实体详情需要可信的时间字段');
  }
}

export function tableAnalysisProjection(component: DataRecord, channels: CliDataBinding['channels']) {
  const option = tableOption(record(component.option));
  requireProjection(option);
  if (Object.keys(channels).some(key => key !== 'columns')) throw cliError(422, 'DATA_BINDING_CHANNEL_INVALID', '分析表格只支持 columns 补充字段');
  const extra = channels.columns;
  return [...new Set([...referencedFields(option), ...(Array.isArray(extra) ? extra : extra ? [extra] : [])])];
}

function currentAnalysisBinding(component: DataRecord) {
  const request = record(component.request);
  const mode = Number(request.requestDataType ?? 0);
  return mode === 3 ? record(request.dataModelConfig).analysisTable === true
    : mode === 4 && record(record(request.dataAccessConfig).fixedBinding).analysisTable === true;
}

function updateColumns(before: unknown, columns: Columns) {
  if (new Set(columns.map(column => column.field)).size !== columns.length) {
    throw cliError(422, 'INVALID_ARGUMENT', '分析表格字段不能重复');
  }
  const previous = new Map(entries(before).map(column => [column.field, column]));
  return columns.map(column => ({ visible: true, ...previous.get(column.field), ...column }));
}

export function tableAnalysisSummary(option: DataRecord) {
  const mode = tableAnalysisMode('TablesBasic', option);
  if (mode === 'legacy') return { mode };
  const { mode: _mode, ...fields } = modeSchemas[mode].shape;
  const source = tableOption(option), values = readOptionFields(fields, source);
  if (mode === 'quality') return { ...values, mode, source: source.dataMode === 'sample' ? 'sample' : 'live' };
  const columnKey = mode === 'records' ? 'recordColumns' : 'detailFields';
  return { ...values, mode, dataMode: source.dataMode, fields: source.fields, filterFields: source.filterFields,
    qualityFields: source.qualityFields, [columnKey]: source[columnKey], ...(mode === 'detail' ? { resourceFields: source.resourceFields } : {}) };
}

function write(component: DataRecord, settings: Settings) {
  const option = record(component.option), previousMode = tableAnalysisMode('TablesBasic', option);
  if (previousMode === 'records' && record(option.biQuery).enabled && (settings.mode !== 'records' ||
      Object.keys(settings).some(key => !['mode', 'heading', 'themePreset', 'density', 'timeZone'].includes(key)))) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '请先用 configure-table-query 恢复原来源，再调整记录表模式或字段');
  }
  if (settings.mode === 'legacy') {
    if (previousMode === 'legacy') return option;
    if (currentAnalysisBinding(component)) throw cliError(409, 'DATA_BINDING_CHANGED', '请先解除分析数据绑定，再返回普通表格');
    const bound = Number(record(component.request).requestDataType ?? 0) !== 0 || option.dataset != null;
    const { tableSourcePaused: _pause, ...retained } = option;
    return { ...retained, analysisMode: 'legacy', dataMode: bound ? 'bound' : 'pending', ...(!bound ? { tableSourcePaused: true } : {}) };
  }
  if (settings.mode === 'quality') {
    const { mode, source, ...patch } = settings;
    const sample = source === 'sample' || (source === undefined && previousMode === mode && option.dataMode === 'sample');
    return { ...option, ...patch, analysisMode: mode, dataMode: sample ? 'sample' : 'pending', tableSourcePaused: true };
  }
  const { mode, fields, filterFields, ...patch } = settings;
  const next: DataRecord = { ...option, ...patch, analysisMode: mode,
    ...(fields ? { fields: { ...record(option.fields ?? tableDefaults.fields), ...fields } } : {}),
    ...(filterFields ? { filterFields: { ...record(option.filterFields ?? tableDefaults.filterFields), ...filterFields } } : {}),
  };
  if (settings.mode === 'records' && settings.recordColumns) next.recordColumns = updateColumns(option.recordColumns, settings.recordColumns);
  if (settings.mode === 'detail') {
    if (settings.detailFields) next.detailFields = updateColumns(option.detailFields, settings.detailFields);
    next.selectionMode = next.detailIdentity === 'record' ? 'records' : 'entities';
  }
  const beforeFields = new Set(referencedFields(tableOption(option)));
  const addsFields = referencedFields(tableOption(next)).some(field => !beforeFields.has(field));
  if (previousMode !== mode || settings.dataMode === 'pending' || (next.dataMode === 'bound' && addsFields)) {
    next.dataMode = 'pending';
    next.tableSourcePaused = true;
  } else if (next.dataMode === 'bound' && currentAnalysisBinding(component)) requireProjection(tableOption(next));
  return next;
}

export type PageTableAnalysisChange = {
  kind: 'page-table-analysis'; id: string; type: 'TablesBasic'; settings: Settings; previousHash: string;
  previous: ReturnType<typeof tableAnalysisSummary>; next: ReturnType<typeof tableAnalysisSummary>;
};

export function planTableAnalysis(id: string, type: string, component: DataRecord, settings: Settings): PageTableAnalysisChange | undefined {
  if (type !== 'TablesBasic') throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '分析表格设置适用于 TablesBasic');
  const option = record(component.option), next = write(component, settings);
  const previousHash = projectRequestHash([option, component.request]);
  if (previousHash === projectRequestHash([next, component.request])) return;
  component.option = next;
  return { kind: 'page-table-analysis', id, type, settings, previousHash, previous: tableAnalysisSummary(option), next: tableAnalysisSummary(next) };
}

export function applyTableAnalysis(component: DataRecord, change: PageTableAnalysisChange) {
  if (projectRequestHash([record(component.option), component.request]) !== change.previousHash) {
    throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '分析表格配置已变化，请重新预检');
  }
  component.option = write(component, change.settings);
}
