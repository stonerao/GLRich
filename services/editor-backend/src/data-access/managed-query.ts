import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveQueryParameters } from '../data-model/parameters';
import { projectRequestHash } from '../projects/project-creation-requests';
import { analysisIdentifier } from './analysis/columns';
import { compileAnalysisSql } from './analysis/sql';
import type { DatabaseAdapter } from './adapters/database-adapter.interface';
import type { DataAccess } from './entities/data-access.entity';

type QueryAccess = Pick<DataAccess, 'ownerId' | 'accessCode' | 'sourceType' | 'mode' | 'dbCode' | 'sqlText' | 'httpConfig' |
  'inputParams' | 'outputFields' | 'resultType' | 'blueprintData'>;

export function managedQuerySigningKey() {
  return process.env.GLRICH_CLI_DATA_ACCESS_SIGNING_KEY || process.env.JWT_SECRET;
}

export function managedQueryFingerprint(access: QueryAccess, key: string) {
  return createHmac('sha256', key).update('cli-data-access:' + projectRequestHash([
    access.ownerId, access.accessCode, access.sourceType, access.mode, access.dbCode || '',
    access.sqlText || '', access.httpConfig || null, access.inputParams || [], access.outputFields || [], access.resultType,
    access.blueprintData?.cliEndpoint || null,
  ])).digest('hex');
}

export function isManagedQueryAccess(access: DataAccess) {
  const authority = access.blueprintData?.cliQueryAuthority;
  const key = managedQuerySigningKey();
  if (!key || typeof authority !== 'string' || !/^[a-f0-9]{64}$/.test(authority)) return false;
  return timingSafeEqual(Buffer.from(authority, 'hex'), Buffer.from(managedQueryFingerprint(access, key), 'hex'));
}

export function managedQueryParameters(access: DataAccess, supplied: Record<string, unknown>) {
  const definitions = access.inputParams || [];
  const names = new Set(definitions.map(({ name }) => name));
  if (Object.entries(supplied).some(([name, value]) =>
    !names.has(name) || (value != null && !['string', 'number', 'boolean'].includes(typeof value)))) {
    throw new BadRequestException('查询只接受已声明的标量参数');
  }
  return resolveQueryParameters(definitions, supplied);
}

export function compileManagedAccessSql(statement: string, parameters: Record<string, unknown>, adapter: DatabaseAdapter) {
  const base = compileAnalysisSql(statement, parameters, adapter, {
    modelParameters: true, allowPaginationParameters: false,
  });
  return { ...base, table: '(' + base.sql + '\n) ' + analysisIdentifier(adapter.type, '__managed_access') };
}

export function projectManagedHttpRows(access: DataAccess, rows: Record<string, unknown>[]) {
  return rows.map(row => Object.fromEntries(access.outputFields.map(field => {
    const value = String(field.name).split('.').reduce<unknown>((current, segment) => {
      if (current && typeof current === 'object' && Object.hasOwn(current, segment)) {
        return (current as Record<string, unknown>)[segment];
      }
      return undefined;
    }, row);
    return [field.alias || field.name, value ?? null];
  })));
}
