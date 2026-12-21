import type { CliPageDataAccess } from '@w3d/contracts/schemas';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { supportsCompleteFixedTable } from '../data-access/runtime-reference';
import { projectRequestHash } from '../projects/project-creation-requests';
import { fixedDataAccessFields, fixedDataAccessParameters, validateFixedDataAccessParameters } from './data-access';
import { applyBoundVisualData, metricBindingIssue, validateVisualChannels } from './data-binding';
import { comparisonSourceIssue, isPeriodComparison, periodFields } from './page-comparison';
import { requiresTableAnalysisRows, tableAnalysisBindingIssue, tableAnalysisProjection } from './page-table-analysis';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Channels = CliPageDataAccess['channels'];
type AccessConfig = {
  accessCode: string; accessName: string; sourceType: string; mode: 'table' | 'sql'; resultType: string;
  parameters: NonNullable<CliPageDataAccess['parameters']>;
  inputParams: { name: string; type?: string; required: boolean }[];
  outputFields: { name: string; type?: string }[];
  fixedBinding?: { id: string; revision: string; encodeMapping: Channels; fields: string[]; completeResult?: true; analysisTable?: true };
};
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function readPageDataAccess(component: DataRecord) {
  const request = record(component.request), config = record(request.dataAccessConfig), binding = record(config.fixedBinding);
  if (Number(request.requestDataType) !== 4 || typeof binding.id !== 'string') return;
  return { id: binding.id, revision: binding.revision, name: config.accessName, resultType: config.resultType,
    channels: record(binding.encodeMapping), parameterNames: Object.keys(record(config.parameters)) };
}

export type PageDataAccessChange = {
  kind: 'page-data-access'; id: string; type: string; previousHash: string; config: AccessConfig;
  previous: ReturnType<typeof readPageDataAccess>; next: NonNullable<ReturnType<typeof readPageDataAccess>>;
  comparison?: ReturnType<typeof periodFields>;
  analysisTable?: true;
};

function bindingHash(component: DataRecord, complete: boolean) {
  const option = record(component.option);
  const { dataset, dataMode, tableSourcePaused } = option;
  return projectRequestHash([component.request, dataset, dataMode, tableSourcePaused, record(component.variableBindings).dataset,
    ...(complete ? [option] : [])]);
}

export function writePageDataAccess(component: DataRecord, type: string, config: AccessConfig, comparison?: ReturnType<typeof periodFields>, analysisTable = false) {
  const request = record(component.request), option = record(component.option), mode = Number(request.requestDataType ?? 0);
  const { dataModelConfig, ...retained } = request;
  component.request = {
    ...retained,
    ...(mode === 3 && dataModelConfig !== undefined ? { inactiveDataModelConfig: dataModelConfig } : {}),
    ...(mode === 0 && option.dataset !== undefined ? { staticDataset: structuredClone(option.dataset) } : {}),
    requestDataType: 4, requestDataAccessCode: config.accessCode, dataAccessConfig: config,
  };
  applyBoundVisualData(component, type, comparison, analysisTable);
}

export function planPageDataAccess(id: string, type: string, component: DataRecord, operation: CliPageDataAccess, access: DataAccess): PageDataAccessChange | undefined {
  if (record(component.variableBindings).dataset) {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '请先解除图层数据集上的变量绑定');
  }
  const period = isPeriodComparison(type, component);
  const analysisTable = requiresTableAnalysisRows(type, record(component.option));
  const complete = period || analysisTable;
  const issue = metricBindingIssue(type, component) ?? tableAnalysisBindingIssue(type, component) ?? (complete ? comparisonSourceIssue(component) : undefined);
  if (issue) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', issue);
  if (complete && !supportsCompleteFixedTable(access)) {
    throw cliError(422, 'DATA_ACCESS_UNAVAILABLE', '分析组件需要支持完整读取的固定表列表');
  }
  const definitions = fixedDataAccessFields(access);
  const requireFields = (names: string[]) => new Map(names.map(name => {
    const matches = definitions.filter(field => field.name === name);
    if (matches.length !== 1) throw cliError(422, 'DATA_ACCESS_FIELD_UNAVAILABLE', '接入未声明唯一可用的输出字段', { field: name });
    return [name, { dataType: matches[0].type }];
  }));
  const tableFields = analysisTable ? tableAnalysisProjection(component, operation.channels) : undefined;
  if (tableFields) requireFields(tableFields);
  const fields = tableFields ?? validateVisualChannels(type, operation.channels, requireFields, period).fields;
  const comparison = period ? periodFields(component, operation.channels) : undefined;
  const parameters = operation.parameters ?? {};
  validateFixedDataAccessParameters(access, parameters);
  const config: AccessConfig = {
    accessCode: access.accessCode, accessName: access.accessName, sourceType: access.sourceType,
    mode: access.mode === 'sql' ? 'sql' : 'table', resultType: access.resultType,
    parameters,
    inputParams: fixedDataAccessParameters(access).map(({ name, required, type }) => ({ name, required, ...(type ? { type } : {}) })),
    outputFields: definitions.map(({ name, type }) => ({ name, ...(type ? { type } : {}) })),
    fixedBinding: { ...operation.dataAccess, encodeMapping: analysisTable ? { columns: fields } : operation.channels, fields,
      ...(complete ? { completeResult: true } : {}), ...(analysisTable ? { analysisTable: true } : {}) },
  };
  const previousHash = bindingHash(component, complete), next = { ...component };
  writePageDataAccess(next, type, config, comparison, analysisTable);
  if (bindingHash(next, complete) === previousHash) return;
  return { kind: 'page-data-access', id, type, previousHash, config, previous: readPageDataAccess(component), next: readPageDataAccess(next)!,
    ...(comparison ? { comparison } : {}), ...(analysisTable ? { analysisTable: true } : {}) };
}

export function applyPageDataAccess(component: DataRecord, change: PageDataAccessChange) {
  if (bindingHash(component, Boolean(change.comparison || change.analysisTable)) !== change.previousHash) throw cliError(409, 'DATA_BINDING_CHANGED', '数据接入绑定已变化，请重新预检');
  writePageDataAccess(component, change.type, change.config, change.comparison, change.analysisTable);
}
