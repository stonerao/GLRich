import type { DataRecord } from '@w3d/screen-core';

export type SourceType = 'db' | 'file' | 'http';
export interface HttpPair extends DataRecord { key: string; value: string; enabled?: boolean; secret?: boolean; encoding?: string; omitEmpty?: boolean }
export interface HttpConfig extends DataRecord { sourceId?: string; method: string; url: string; headers?: HttpPair[]; queryParams?: HttpPair[]; bodyType?: string; bodyText?: string; bodyParams?: HttpPair[]; responsePath?: string; timeoutMs?: number }
export interface ParameterOption extends DataRecord { label: string; value: string | number | boolean | null }
export interface AccessParameter extends DataRecord {
    name: string; type: string; defaultValue?: unknown; required?: boolean; description?: string; builtin?: boolean;
    valueSource?: string; sourceKey?: string; systemKey?: string; sourceComponentId?: string; sourceComponentField?: string;
    controlType?: string; optionSource?: string; optionAccessCode?: string; optionLabelField?: string; optionValueField?: string; dependsOn?: string[]; options?: ParameterOption[];
}
export interface AccessField extends DataRecord { name: string; type: string; alias?: string; description?: string }
export interface AccessDefinition extends DataRecord {
    categoryId?: string | null;
    id?: string; ownerId?: string | null; accessCode: string; accessName: string; sourceType: SourceType; dbCode?: string; fileSourceId?: string; physicalTableName?: string;
    folderId?: string | null; mode: 'table' | 'sql' | 'pipeline'; tableName?: string; sqlText?: string; httpConfig?: HttpConfig; inputParams?: AccessParameter[]; outputFields?: AccessField[];
    blueprintData?: DataRecord; resultType: 'list' | 'object'; remark?: string; sortOrder: number; status?: number; updatedAt?: string;
}
