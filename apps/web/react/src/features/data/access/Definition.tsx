import { lazy, Suspense } from 'react';
import { Button, FieldRow, Select, Spinner } from '@w3d/ui';
import { fetchDatabaseColumns, fetchDatabaseTables, fetchFileTables, type AccessDefinition, type DbSource, type FileSource } from '../../../api/data-access';
import type { ModelSource } from '../../../api/models';
import { useResource } from '../useResource';
import { HttpFields } from './HttpFields';
import { switchAccessMode } from './pipeline/document';

const SqlEditor = lazy(() => import('../models/sql/Editor').then(module => ({ default: module.SqlEditor })));

export function AccessDefinitionFields({ model, databases, files, change, disabled }: {
    model: AccessDefinition; databases: DbSource[]; files: FileSource[];
    change: (value: Partial<AccessDefinition>) => void; disabled: boolean;
}) {
    const { sourceType, dbCode, fileSourceId, mode } = model;
    const database = databases.find(item => item.dbCode === dbCode);
    const table = model.tableName || model.physicalTableName || '';
    const key = JSON.stringify([sourceType, dbCode, fileSourceId]);
    const tables = useResource(key, async signal => sourceType === 'db'
        ? (await fetchDatabaseTables(dbCode!, signal)).map(name => ({ name, label: name }))
        : (await fetchFileTables(fileSourceId!, signal)).map(item => ({ name: item.tableName, label: item.sheetName })),
    !disabled && (sourceType === 'db' ? Boolean(dbCode) : sourceType === 'file' && Boolean(fileSourceId)));
    const columns = useResource(key + ':' + table, signal => fetchDatabaseColumns(dbCode!, table, signal),
        !disabled && mode === 'sql' && sourceType === 'db' && Boolean(table));
    const source: ModelSource | undefined = database ? {
        id: database.id, datasourceId: database.id, datasourceName: database.dbName, sourceType: 'db',
        datasourceType: database.dbType === 'mssql' ? 'SQLSERVER' : database.dbType.toUpperCase(), status: database.status,
    } : undefined;
    const tableOptions = (tables.data || []).map(item => ({ value: item.name, label: item.label }));
    if (table && !tableOptions.some(item => item.value === table)) tableOptions.push({ value: table, label: table });

    return <div className="access-workspace-source-fields">
        <FieldRow label="来源类型"><Select label="接入来源类型" value={sourceType} disabled={disabled}
            options={[{ value: 'http', label: 'HTTP 请求' }, { value: 'db', label: '数据库' }, { value: 'file', label: '文件来源' }]}
            onValueChange={value => change({
                ...switchAccessMode(model, 'table'), sourceType: value as AccessDefinition['sourceType'],
                dbCode: '', fileSourceId: '', tableName: '', physicalTableName: '', folderId: null,
            })} /></FieldRow>
        {sourceType === 'http' ? <HttpFields compact value={model.httpConfig || { method: 'GET', url: '', bodyType: 'none' }}
            disabled={disabled} change={httpConfig => change({ httpConfig })} /> : <>
            {sourceType === 'db' ? <>
                <FieldRow label="数据库连接"><Select label="接入数据库连接" disabled={disabled} value={dbCode || ''} placeholder="选择数据库"
                    options={databases.map(item => ({ value: item.dbCode, label: item.dbName + ' · ' + item.database }))}
                    onValueChange={dbCode => change({ dbCode, tableName: '', physicalTableName: '', folderId: null })} /></FieldRow>
                <FieldRow label="查询方式"><Select label="接入查询方式" value={mode} disabled={disabled}
                    options={[{ value: 'table', label: '数据表' }, { value: 'sql', label: 'SQL' }]}
                    onValueChange={value => change(switchAccessMode(model, value === 'sql' ? 'sql' : 'table'))} /></FieldRow>
            </> : <FieldRow label="文件来源"><Select label="接入文件来源" disabled={disabled} value={fileSourceId || ''} placeholder="选择文件来源"
                options={files.map(item => ({ value: item.id, label: item.sourceName }))}
                onValueChange={fileSourceId => change({ fileSourceId, tableName: '', physicalTableName: '', folderId: null })} /></FieldRow>}
            {tables.error && <p className="form-error" role="alert">{tables.error} <Button size="sm" onClick={tables.reload}>重试表结构</Button></p>}
            <FieldRow label={mode === 'sql' ? '参考表结构' : '数据表'}><Select label="接入数据表" value={table}
                disabled={disabled || tables.loading} placeholder="选择数据表" options={tableOptions}
                onValueChange={name => change({ tableName: name, ...(sourceType === 'file' ? { physicalTableName: name } : {}) })} /></FieldRow>
            {mode === 'sql' && <Suspense fallback={<Spinner label="加载 SQL 编辑器" />}>
                <SqlEditor value={model.sqlText || ''} disabled={disabled} change={sqlText => change({ sqlText })}
                    source={source} tables={tables.data?.map(item => item.name) || []}
                    columns={{ table, fields: (columns.data || []).map(column => ({ fieldName: column.name, dataType: column.type, fieldComment: column.comment })) }} />
            </Suspense>}
        </>}
    </div>;
}
