import { BadRequestException } from '@nestjs/common';
import { biQueryRequestSchema, type BIQueryRequest, type BIQueryResult, type CliPageTableQueryOperation } from '@w3d/contracts/schemas';
import type { DataAccessAnalysisService } from '../data-access/analysis/service';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { projectRequestHash } from '../projects/project-creation-requests';
import { validateFixedDataAccessParameters } from './data-access';
import { optionRecord as record } from './display-fields';
import type { LayerTools } from './page-structure';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
type Operation = CliPageTableQueryOperation;
export type BIDataAccessReference = NonNullable<Operation['dataAccess']>;
export type BIPageBinding = { reference: BIDataAccessReference; accessCode: string; params: BIQueryRequest['params'] };

export function biPageQuerySummary(component: DataRecord) {
  const query = record(record(component.option).biQuery);
  if (Object.keys(query).length === 0) return;
  return { enabled: query.enabled === true, accessCode: typeof query.accessCode === 'string' ? query.accessCode : undefined,
    accessId: typeof query.accessId === 'string' ? query.accessId : undefined,
    parameterNames: Object.keys(record(query.params)) };
}

export function biSourceHash(component: DataRecord) {
  return projectRequestHash([record(component.option), record(component.request)]);
}

export function replaceBIPageSource(component: DataRecord, binding: BIPageBinding | null, recordFields: string[], kind: 'table' | 'analysis', tools: LayerTools) {
  const option = { ...record(component.option) }, request = { ...record(component.request) };
  const prior = record(option.biQuery), backup = tools.draftBiSource(option);
  if ((prior.enabled || backup?.local) && !tools.draftSourceMatches(option, request)) {
    throw cliError(409, 'DATA_BINDING_CHANGED', '分析来源备份与当前请求不一致，请先在网页核对');
  }
  if (!binding) {
    if (!prior.enabled && !backup?.local) return;
    tools.disableBiSource(option, request, kind);
  } else {
    const localSource = Number(request.requestDataType ?? 0) !== 0 || option.dataset != null;
    if (!prior.enabled || (!backup?.local && localSource)) {
      if (backup?.local) throw cliError(409, 'DATA_BINDING_CHANGED', '请先恢复已暂停的来源备份');
      tools.enableBiSource(option, request, false, kind === 'analysis');
    }
    option.biQuery = { ...record(option.biQuery), enabled: true, accessId: binding.reference.id, accessCode: binding.accessCode,
      params: binding.params, recordFields, publicParams: [], parameterBindings: {} };
    option.dataMode = 'bound';
    option.updatedAt = '';
    option.dataset = null;
  }
  component.option = option;
  component.request = request;
}

export function prepareBIPageQueries(access: DataAccess, reference: BIDataAccessReference, supplied: Operation['parameters'], drafts: [DataRecord, ...DataRecord[]]) {
  const params = supplied ?? {};
  validateFixedDataAccessParameters(access, params);
  const queries = drafts.map(draft => {
    const parsed = biQueryRequestSchema.safeParse({ ...draft, accessCode: access.accessCode, accessId: reference.id, params });
    if (!parsed.success) throw cliError(422, 'INVALID_ARGUMENT', '分析查询字段、参数或分页设置无效', {
      issues: parsed.error.issues.map(({ path, code }) => ({ path, code })),
    });
    return parsed.data;
  });
  return { binding: { reference, accessCode: access.accessCode, params: queries[0].params }, queries };
}

export async function validateBIPageQueries(access: DataAccess, binding: BIPageBinding, queries: BIQueryRequest[], projected: string[], service: DataAccessAnalysisService) {
  const user = { id: access.ownerId! };
  try {
    const { columns } = await service.schema(binding.accessCode, user, binding.params, binding.reference.id);
    const available = new Set(columns.filter(column => column.type !== 'unsupported').map(column => column.name));
    const missing = projected.find(field => !available.has(field));
    if (missing) throw cliError(422, 'DATA_ACCESS_FIELD_UNAVAILABLE', '分析来源没有可用的目标字段', { field: missing });
    const results: BIQueryResult[] = [];
    for (const query of queries) results.push(await service.query(binding.accessCode, query, user));
    return results;
  } catch (error) {
    if (error instanceof BadRequestException) throw cliError(422, 'DATA_ACCESS_UNAVAILABLE', error.message);
    throw error;
  }
}
