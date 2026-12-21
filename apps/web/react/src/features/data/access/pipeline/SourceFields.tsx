import { Button, CommitTextField, FieldRow, NumericField, Select, Spinner, Switch } from '@w3d/ui';
import { fetchDatabaseColumns, fetchDatabaseTables, fetchFileColumns, fetchFileTables, type DbSource, type FileSource } from '../../../../api/data-access';
import { useResource } from '../../useResource';
import { HttpFields } from '../HttpFields';
import { OutputFields } from '../OutputFields';
import { ParametersEditor } from '../parameters/Editor';
import type { PipelineNode } from './types';
import { WebhookFields } from './WebhookFields';

export function SourceFields({ accessId, node, databases, files, change, disabled, compact }: { accessId?: string; node: PipelineNode; databases: DbSource[]; files: FileSource[]; change: (patch: Partial<PipelineNode>) => void; disabled?: boolean; compact?: boolean }) {
    const type = node.sourceType || 'db', key = JSON.stringify([type, node.dbCode, node.fileSourceId]), table = node.tableName || node.physicalTableName || '';
    const tableSource = type === 'db' || type === 'file';
    const tables = useResource(key, async signal => type === 'file' ? (await fetchFileTables(node.fileSourceId!, signal)).map(item => ({ value: item.tableName, label: item.sheetName })) : (await fetchDatabaseTables(node.dbCode!, signal)).map(value => ({ value, label: value })), !disabled && tableSource && Boolean(type === 'file' ? node.fileSourceId : node.dbCode));
    const columns = useResource(key + ':' + table, signal => type === 'file' ? fetchFileColumns(table, signal) : fetchDatabaseColumns(node.dbCode!, table, signal), !disabled && tableSource && Boolean(table));
    const options = [...tables.data || []]; if (table && !options.some(item => item.value === table)) options.push({ value: table, label: table });
    return <div><FieldRow label="来源类型"><Select label="管道来源类型" value={type} disabled={disabled} options={[['db', '数据库'], ['file', '文件来源'], ['http', 'HTTP 请求'], ['webhook', 'Webhook 接收']].map(([value, label]) => ({ value, label }))} onValueChange={sourceType => change({ sourceType: sourceType as PipelineNode['sourceType'], dbCode: '', fileSourceId: '', tableName: '', physicalTableName: '' })} /></FieldRow>
        {type === 'db' && <FieldRow label="数据库"><Select label="管道数据库" value={node.dbCode || ''} disabled={disabled} placeholder="选择数据库" options={[...new Map(databases.map(item => [item.dbCode, { value: item.dbCode, label: item.dbName + ' · ' + item.database }])).values()]} onValueChange={dbCode => change({ dbCode, tableName: '', physicalTableName: '' })} /></FieldRow>}
        {type === 'file' && <FieldRow label="文件来源"><Select label="管道文件来源" value={node.fileSourceId || ''} disabled={disabled} placeholder="选择文件来源" options={files.map(item => ({ value: item.id, label: item.sourceName }))} onValueChange={fileSourceId => change({ fileSourceId, tableName: '', physicalTableName: '' })} /></FieldRow>}
        {type === 'http' && <HttpFields compact={compact} value={node.httpConfig || { method: 'GET', url: '' }} disabled={disabled} change={httpConfig => change({ httpConfig })} />}
        {type === 'webhook' && <WebhookFields key={node.id} accessId={accessId} node={node} disabled={disabled} change={change} />}
        {tableSource ? <>
            <FieldRow label="数据表"><Select label="管道数据表" value={table} disabled={disabled || tables.loading} placeholder="选择数据表" options={options} onValueChange={tableName => change({ tableName, ...(type === 'file' ? { physicalTableName: tableName } : {}) })} /></FieldRow>
            {tables.error && <p className="form-error" role="alert">{tables.error}<Button size="sm" onClick={tables.reload}>重试</Button></p>}
            {columns.loading ? <Spinner label="读取管道来源字段" /> : columns.error ? <p className="form-error" role="alert">{columns.error}</p> : <details><summary>来源字段与预读输出</summary><div className="access-column-picks">{columns.data?.map(column => <Button key={column.name} size="sm" disabled={disabled || node.outputFields?.some(field => field.name === column.name)} onClick={() => change({ outputFields: [...node.outputFields || [], { name: column.name, type: column.type, description: column.comment }] })}>{column.comment || column.name}</Button>)}</div><OutputFields fields={node.outputFields || []} change={outputFields => change({ outputFields })} disabled={disabled} compact /></details>}
        </> : <details><summary>来源输出字段</summary><OutputFields fields={node.outputFields || []} change={outputFields => change({ outputFields })} disabled={disabled} compact /></details>}
        <details className="access-source-options" open={compact ? undefined : true}><summary>来源选项</summary>
        <FieldRow label="读取上限"><NumericField aria-label="来源读取上限" value={node.rowLimit ?? 5000} min={1} max={50000} step={1} disabled={disabled} onValueCommit={rowLimit => change({ rowLimit: rowLimit ?? 5000 })} /></FieldRow>
        {type !== 'webhook' && <details><summary>来源查询参数</summary><FieldRow label="独立参数" hint="关闭时沿用接入参数；开启并留空时，此来源不生成参数过滤条件。"><Switch aria-label="来源使用独立参数" checked={Array.isArray(node.inputParams)} disabled={disabled} onCheckedChange={enabled => change({ inputParams: enabled ? [] : undefined })} /></FieldRow>{Array.isArray(node.inputParams) && <ParametersEditor parameters={node.inputParams} disabled={disabled} change={inputParams => change({ inputParams })} />}</details>}
        {!compact && <FieldRow label="节点标识"><CommitTextField label="来源节点 ID" value={node.id} disabled onValueCommit={() => undefined} /></FieldRow>}
        </details>
    </div>;
}
