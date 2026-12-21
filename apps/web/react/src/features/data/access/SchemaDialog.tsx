import { useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { fetchDatabaseColumns, fetchDatabaseTables, fetchFileColumns, fetchFileTables, type DbSource, type FileSource } from '../../../api/data-access';
import { useResource } from '../useResource';

export function SchemaDialog({ database, file, close }: { database?: DbSource; file?: FileSource; close: () => void }) {
    const [table, setTable] = useState(''), [keyword, setKeyword] = useState('');
    const key = database?.id || file!.id;
    const tables = useResource(key, async signal => database ? (await fetchDatabaseTables(database.dbCode, signal)).map(name => ({ name, label: name })) : (await fetchFileTables(file!.id, signal)).map(item => ({ name: item.tableName, label: item.sheetName + ' · ' + item.rowCount + ' 行' })));
    const columns = useResource(key + ':' + table, signal => database ? fetchDatabaseColumns(database.dbCode, table, signal) : fetchFileColumns(table, signal), Boolean(table));
    const query = keyword.trim().toLowerCase();
    const options = (tables.data || []).filter(item => item.name.toLowerCase().includes(query) || item.label.toLowerCase().includes(query))
        .map(item => ({ value: item.name, label: item.label }));
    const selected = options.some(option => option.value === table) ? table : '';
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={(database?.dbName || file!.sourceName) + ' · 表字段'} description="读取当前来源的真实表结构。" className="access-wide-dialog">
        {tables.loading ? <Spinner label="读取数据表" /> : tables.error ? <EmptyState title="表结构读取失败" description={tables.error} action={<Button onClick={tables.reload}>重试</Button>} /> : <>
            <div className="access-source-tools">
                <Input aria-label="搜索表名" placeholder="搜索表名" value={keyword} onChange={event => setKeyword(event.target.value)} />
                <Select label="浏览数据表" value={selected} placeholder="选择数据表" options={options} disabled={!options.length} onValueChange={setTable} />
            </div>
            {!options.length && <p role="status" className="muted">{query ? '没有匹配的数据表' : '当前来源没有可浏览的数据表'}</p>}
        </>}
        {columns.loading && table ? <div className="list-loading"><Spinner label="读取字段结构" /></div> : columns.error ? <EmptyState title="字段读取失败" description={columns.error} action={<Button onClick={columns.reload}>重试</Button>} /> : columns.data && <>
            <h3>{table} <span className="muted">· {columns.data.length} 个字段</span></h3>
            <div className="access-table-scroll"><table className="project-table"><thead><tr><th>字段</th><th>说明</th><th>类型</th><th>键</th><th>可空</th><th>默认值</th></tr></thead><tbody>{columns.data.map(column => <tr key={column.name}><td>{column.name}</td><td>{column.comment || '—'}</td><td>{column.type}</td><td>{column.key || '—'}</td><td>{column.nullable ? '是' : '否'}</td><td>{column.defaultValue === null || column.defaultValue === undefined ? '—' : String(column.defaultValue)}</td></tr>)}</tbody></table></div>
        </>}
    </DialogContent></Dialog>;
}
