import type { CliPageDataUnbind } from '@w3d/contracts/schemas';
import { projectRequestHash } from '../projects/project-creation-requests';
import { dataBindingChannels, dataBindingSummary } from './data-binding';
import { readPageDataAccess } from './page-data-access';
import { isPeriodComparison } from './page-comparison';
import { tableAnalysisMode } from './page-table-analysis';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export type PageDataUnbindChange = {
  kind: 'page-data-unbind'; id: string; type: string; beforeHash: string;
  binding: CliPageDataUnbind['binding'];
  previous: NonNullable<ReturnType<typeof dataBindingSummary> | ReturnType<typeof readPageDataAccess>>;
  next: { source: 'static'; hasSavedDataset: boolean };
};

function bindingHash(component: DataRecord) {
  const { dataset, dataMode, tableSourcePaused } = record(component.option);
  return projectRequestHash([component.request, dataset, dataMode, tableSourcePaused]);
}

export function planPageDataUnbind(id: string, type: string, component: DataRecord, { binding }: CliPageDataUnbind): PageDataUnbindChange | undefined {
  if (!dataBindingChannels(type).length) throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '该组件未开放 CLI 数据绑定');
  const request = record(component.request);
  if (Number(request.requestDataType ?? 0) === 0) return;
  const previous = binding === 'model' ? dataBindingSummary(component) : readPageDataAccess(component);
  if (!previous) throw cliError(409, 'DATA_BINDING_CHANGED', '当前数据来源与指定的绑定类型不匹配');
  return {
    kind: 'page-data-unbind', id, type, binding, previous, beforeHash: bindingHash(component),
    next: { source: 'static', hasSavedDataset: request.staticDataset != null },
  };
}

export function applyPageDataUnbind(component: DataRecord, change: PageDataUnbindChange) {
  if (bindingHash(component) !== change.beforeHash) throw cliError(409, 'DATA_BINDING_CHANGED', '数据绑定已变化，请重新预检');
  const request: DataRecord = { ...record(component.request), requestDataType: 0 };
  if (change.binding === 'model') {
    delete request.dataModelConfig;
    delete request.inactiveDataModelConfig;
  } else {
    delete request.dataAccessConfig;
    delete request.requestDataAccessCode;
  }
  const dataset = structuredClone(request.staticDataset ?? null);
  const option: DataRecord = { ...record(component.option), dataset };
  if (change.type === 'TablesBasic' || Object.hasOwn(option, 'dataMode')) {
    const tableAnalysis = tableAnalysisMode(change.type, option);
    option.dataMode = tableAnalysis === 'quality' && option.dataMode === 'sample' ? 'sample'
      : dataset === null || isPeriodComparison(change.type, component) || tableAnalysis !== 'legacy' ? 'pending' : 'bound';
    if (option.dataMode !== 'bound' && change.type === 'TablesBasic') option.tableSourcePaused = true;
    else delete option.tableSourcePaused;
  }
  component.request = request;
  component.option = option;
}
