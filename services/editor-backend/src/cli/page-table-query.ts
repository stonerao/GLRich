import type { CliPageTableQueryOperation } from '@w3d/contracts/schemas';
import type { DataAccessAnalysisService } from '../data-access/analysis/service';
import type { DataAccess } from '../data-access/entities/data-access.entity';
import { optionRecord as record } from './display-fields';
import type { LayerTools } from './page-structure';
import { biPageQuerySummary, biSourceHash, prepareBIPageQueries, replaceBIPageSource, validateBIPageQueries, type BIDataAccessReference, type BIPageBinding } from './page-bi-source';
import { tableAnalysisMode, tableAnalysisProjection, tableAnalysisSummary } from './page-table-analysis';
import { cliError } from './protocol';

type DataRecord = Record<string, unknown>;
async function validateAndBind(
  component: DataRecord, reference: BIDataAccessReference, access: DataAccess, parameters: CliPageTableQueryOperation['parameters'], service: DataAccessAnalysisService,
): Promise<BIPageBinding> {
  const layout: DataRecord = tableAnalysisSummary(record(component.option));
  const shown = Array.isArray(layout.recordColumns) ? layout.recordColumns.map(record).filter(column => column.visible !== false).map(column => column.field) : [];
  const entity = record(layout.fields).entity;
  const fields = [...new Set([...shown, entity].filter(Boolean))];
  const projected = tableAnalysisProjection(component, {});
  const { binding, queries } = prepareBIPageQueries(access, reference, parameters, [{
    kind: 'records', timeZone: layout.timeZone,
    fields, rowKey: layout.rowKey, page: 1, pageSize: 1,
  }]);
  await validateBIPageQueries(access, binding, queries, [...projected, String(layout.rowKey)], service);
  return binding;
}

export type PageTableQueryChange = {
  kind: 'page-table-query'; id: string; type: 'TablesBasic'; beforeHash: string; binding: BIPageBinding | null;
  previous: ReturnType<typeof biPageQuerySummary>; next: ReturnType<typeof biPageQuerySummary>;
};

export async function planTableQuery(id: string, type: string, component: DataRecord, operation: CliPageTableQueryOperation, access: DataAccess | undefined,
  service: DataAccessAnalysisService | undefined, tools: LayerTools): Promise<PageTableQueryChange | undefined> {
  if (tableAnalysisMode(type, record(component.option)) !== 'records') {
    throw cliError(422, 'COMPONENT_PROPERTY_UNAVAILABLE', '服务端明细查询适用于记录模式的 TablesBasic');
  }
  const { dataAccess, parameters } = operation;
  if (dataAccess && (!access || !service)) throw new Error('Missing authorized analysis source');
  const previous = biPageQuerySummary(component), beforeHash = biSourceHash(component);
  const binding = dataAccess && access && service ? await validateAndBind(component, dataAccess, access, parameters, service) : null;
  replaceBIPageSource(component, binding, [], 'table', tools);
  if (biSourceHash(component) === beforeHash) return;
  return { kind: 'page-table-query', id, type: 'TablesBasic', beforeHash, binding, previous, next: biPageQuerySummary(component) };
}

export function applyTableQuery(component: DataRecord, change: PageTableQueryChange, tools: LayerTools) {
  if (biSourceHash(component) !== change.beforeHash) throw cliError(409, 'PAGE_DOCUMENT_CHANGED', '服务端明细配置已变化，请重新预检');
  replaceBIPageSource(component, change.binding, [], 'table', tools);
}
