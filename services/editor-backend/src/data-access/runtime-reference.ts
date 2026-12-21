import type { DataAccess } from './entities/data-access.entity';
import { isManagedQueryAccess } from './managed-query';

export function isDirectDataAccess(access: DataAccess) {
  const blueprint = access.blueprintData;
  return access.mode !== 'pipeline'
    && !blueprint?.pipeline
    && blueprint?.pipelineDesigner?.enabled !== true
    && !blueprint?.outputStructure?.template;
}

function isFixedTable(access: DataAccess) {
  return (!access.mode || access.mode === 'table')
    && ['db', 'file'].includes(access.sourceType)
    && Boolean(access.sourceType === 'file' ? access.physicalTableName || access.tableName : access.tableName);
}

export function supportsFixedDataAccess(access: DataAccess) {
  return isDirectDataAccess(access)
    && (isFixedTable(access) || isManagedQueryAccess(access))
    && Boolean(access.outputFields?.length)
    && (access.resultType === 'list' || access.resultType === 'object');
}

export const FIXED_TABLE_COMPLETE_RESULT_LIMIT = 10_000;

export function supportsCompleteFixedTable(access: DataAccess) {
  return access.resultType === 'list' && !access.blueprintData?.cliQueryAuthority &&
    isFixedTable(access) && supportsFixedDataAccess(access);
}

export function missingFixedDataAccessParameter(access: DataAccess, params: Record<string, unknown>) {
  const filled = (value: unknown): boolean => Array.isArray(value)
    ? value.some(item => item != null && item !== '')
    : value != null && value !== '';
  return (access.inputParams ?? []).find(({ name, required, defaultValue }) => {
    if (!required || name === 'page' || name === 'pageSize') return false;
    const value = Object.hasOwn(params, name) ? params[name] : undefined;
    return !filled(value == null || value === '' ? defaultValue : value);
  })?.name;
}
