import { HttpException } from '@nestjs/common';
import { resolveBIChartKind } from '@w3d/contracts/schemas';
import { In, type DataSource } from 'typeorm';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { supportsFixedDataAccess } from '../data-access/runtime-reference';
import { fixedDataAccessFields, isDataAccessPathField, validateFixedDataAccessParameters } from './data-access';
import { chartQueryProjection } from './page-chart-query';
import type { SceneComponent } from './scene-document';

type DataRecord = Record<string, unknown>;
type Location = { pageUid?: string; sceneId?: string; componentId?: string; bindingId?: string };
export type ProjectDiagnostic = Location & { code: string; message: string; accessId?: string; fields?: string[]; parameter?: string };
type FixedBinding = Location & { accessId: string; code: string; fields: string[]; resultType?: string; parameters?: DataRecord };

const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const records = (value: unknown): DataRecord[] => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown): string => typeof value === 'string' ? value : '';
const uniqueFields = (fields: unknown[]) => [...new Set(fields.filter((field): field is string => typeof field === 'string' && field.length > 0))];

export class FixedDataDiagnostics {
  private readonly bindings: FixedBinding[] = [];

  page(component: DataRecord, globalConfig: unknown, location: Location) {
    const option = record(component.option), query = record(option.biQuery);
    if (query.enabled === true && typeof query.accessId === 'string') {
      const type = text(component.key || record(component.chartConfig).key);
      if (resolveBIChartKind(type, option.analysisMode)) {
        this.bindings.push({ ...location, accessId: query.accessId, code: text(query.accessCode),
          fields: chartQueryProjection(option, query.recordFields), parameters: record(query.params) });
      } else if (option.analysisMode === 'records') {
        const projected = records(option.recordColumns).filter(column => column.visible !== false).map(column => column.field);
        this.bindings.push({ ...location, accessId: query.accessId, code: text(query.accessCode),
          fields: uniqueFields([option.rowKey, ...Object.values(record(option.fields)), ...projected,
            ...(option.filterScope ? Object.values(record(option.filterFields)) : [])]), parameters: record(query.params) });
      }
    }
    let request = record(component.request);
    if (Number(request.requestDataType) === 2) {
      const pond = records(record(globalConfig).requestDataPond).find(item => item.dataPondId === request.requestDataPondId);
      request = record(pond?.dataPondRequestConfig);
    }
    if (Number(request.requestDataType) !== 4) return;
    const config = record(request.dataAccessConfig);
    const binding = record(config.fixedBinding);
    const accessId = text(binding.id);
    if (!accessId) return;
    const fields = Array.isArray(binding.fields) ? binding.fields : Object.values(record(binding.encodeMapping)).flat();
    this.bindings.push({ ...location, accessId, code: text(config.accessCode || request.requestDataAccessCode),
      fields: uniqueFields(fields), resultType: text(config.resultType), parameters: record(config.parameters) });
  }

  scene(components: SceneComponent[], location: Location) {
    for (const component of components) {
      const binding = record(component.dataBinding);
      if (binding.enabled !== true) continue;
      for (const source of records(binding.sources)) {
        const accessId = text(source.accessId);
        if (source.mode !== 'data-access' || source.enabled === false || !accessId) continue;
        const path = text(source.dataPath).split('.');
        const list = /^\d+$/.test(path[0]);
        const field = list ? path[1] : path[0];
        const fields = field && isDataAccessPathField(field) ? [field] : [];
        const pairs = records(source.params);
        const parameters = pairs.every(pair => !pair.valueSource || pair.valueSource === 'input')
          ? Object.fromEntries(pairs.flatMap(({ key, value }) => typeof key === 'string' ? [[key, value] as const] : [])) : undefined;
        this.bindings.push({ ...location, componentId: component.id, bindingId: text(source.id) || undefined, accessId,
          code: text(source.accessCode), fields, resultType: fields.length ? (list ? 'list' : 'object') : undefined, parameters });
      }
    }
  }

  async inspect(db: DataSource, ownerId: string): Promise<ProjectDiagnostic[]> {
    if (!this.bindings.length) return [];
    const ids = [...new Set(this.bindings.map(binding => binding.accessId))];
    const accesses = new Map((await db.getRepository(DataAccess).find({ where: { id: In(ids), ownerId } }))
      .map(access => [access.id, access]));
    return this.bindings.flatMap(({ code, fields, resultType, parameters, ...location }) => {
      const access = accesses.get(location.accessId);
      if (!access) return [{ ...location, code: 'DATA_ACCESS_NOT_FOUND', message: '固定绑定的接入不存在或不可见' }];
      if (code !== access.accessCode) return [{ ...location, code: 'DATA_ACCESS_CODE_CHANGED', message: '固定绑定的接入码与当前接入不一致' }];
      if (access.status !== 1) return [{ ...location, code: 'DATA_ACCESS_DISABLED', message: '固定绑定的接入已停用' }];
      if (!supportsFixedDataAccess(access)) return [{ ...location, code: 'DATA_ACCESS_UNAVAILABLE', message: '当前接入模式不支持固定绑定' }];
      const diagnostics: ProjectDiagnostic[] = [];
      if (resultType && resultType !== access.resultType) {
        diagnostics.push({ ...location, code: 'DATA_ACCESS_RESULT_TYPE_CHANGED', message: '接入结果类型已变化' });
      }
      const output = fixedDataAccessFields(access);
      const missing = fields.filter(field => output.filter(item => item.name === field).length !== 1);
      if (missing.length) diagnostics.push({ ...location, code: 'DATA_ACCESS_FIELD_UNAVAILABLE', message: '接入未声明唯一的绑定输出字段', fields: missing });
      if (parameters !== undefined) {
        try {
          validateFixedDataAccessParameters(access, parameters);
        } catch (error) {
          if (!(error instanceof HttpException)) throw error;
          const { code, message, details } = error.getResponse() as { code: string; message: string; details?: { name?: string } };
          diagnostics.push({ ...location, code, message, ...(details?.name ? { parameter: details.name } : {}) });
        }
      }
      return diagnostics;
    });
  }
}
