import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Database, FileSpreadsheet, Plus } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, IconButton, Input, Select, Spinner } from '@w3d/ui';
import { databaseTypes, deleteDatabase, fetchAccesses, fetchDatabases, fetchFiles, type AccessScope, type DbSource, type FileSource, type SourceType } from '../../../api/data-access';
import { useAction, useResource } from '../useResource';
import { DatabaseDialog } from './DatabaseDialog';
import { DatabaseTest } from './DatabaseTest';
import { ExportSourcesDialog, ImportSourcesDialog } from './db-transfer/Dialog';
import { SchemaDialog } from './SchemaDialog';
import { TransferDialog } from './Transfer';
import { useDataPermissions } from './permissions';
import { HttpSourcesDialog } from './http/Sources';
import { HttpSourceList } from './http/SourceList';
import { DatabaseShares } from './shares/DatabaseShares';
import { SourceShares } from './shares/SourceShares';
import { ReceivedAccesses } from './shares/ReceivedAccesses';
import { fetchHttpSources } from '../../../api/http-sources';
import './styles.css';

export function AccessLibrary() {
    const [params, setParams] = useSearchParams(), [revision, refresh] = useState(0), permissions = useDataPermissions(), action = useAction();
    const type: SourceType = params.get('sourceType') === 'file' ? 'file' : params.get('sourceType') === 'http' ? 'http' : 'db', sourceId = params.get('source') || '';
    const update = (patch: Record<string, string | undefined>) => setParams(before => { const next = new URLSearchParams(before); for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); } return next; }, { replace: true });
    const databases = useResource('db:' + revision, fetchDatabases, type === 'db'), files = useResource('files:' + revision, fetchFiles, type === 'file');
    const httpSources = useResource('http:' + revision, fetchHttpSources, type === 'http');
    const dbKeyword = params.get('dbKeyword') || '', dbType = params.get('dbType') || 'all', keyword = dbKeyword.trim().toLowerCase();
    const visibleDatabases = (databases.data || []).filter(item => (dbType === 'all' || item.dbType === dbType) && (item.dbName + ' ' + item.dbCode).toLowerCase().includes(keyword));
    const firstSourceId = (type === 'db' ? visibleDatabases[0] : files.data?.[0])?.id;
    const database = databases.data?.find(item => item.id === sourceId), file = files.data?.find(item => item.id === sourceId), httpSource = httpSources.data?.find(item => item.id === sourceId), chosen = type === 'http' ? !sourceId || Boolean(httpSource) : Boolean(type === 'db' ? database : file);
    const scope: AccessScope = { sourceType: type, ...(type === 'db' ? { dbCode: database?.dbCode } : type === 'file' ? { fileSourceId: file?.id } : { httpSourceId: httpSource?.id }) }, scopeKey = JSON.stringify(scope);
    const [dbDialog, setDbDialog] = useState<DbSource | 'new' | null>(null), [savedSource, setSavedSource] = useState(''), [schema, setSchema] = useState(false), [transfer, setTransfer] = useState(false), [removing, setRemoving] = useState<DbSource | null>(null);
    const [sharing, setSharing] = useState<DbSource | null>(null);
    const [sharingFile, setSharingFile] = useState<FileSource | null>(null);
    const [received, setReceived] = useState(false);
    const [dbTransfer, setDbTransfer] = useState<'import' | 'export' | null>(null);
    const accesses = useResource(scopeKey + ':' + revision, signal => fetchAccesses(scope, signal), chosen && transfer);
    const reload = () => refresh(value => value + 1);
    useEffect(() => { if (sourceId || type === 'http' || !firstSourceId) return; setParams(before => { const next = new URLSearchParams(before); next.set('source', firstSourceId); return next; }, { replace: true }); }, [sourceId, type, firstSourceId, setParams]);
    useEffect(() => { if (!savedSource || dbDialog) return; setParams(before => { const next = new URLSearchParams(before); next.set('source', savedSource); next.delete('folder'); next.delete('page'); return next; }, { replace: true }); setSavedSource(''); }, [savedSource, dbDialog, setParams]);
    const sourceResource = type === 'db' ? databases : type === 'file' ? files : httpSources;
    const ownsDatabase = Boolean(database && permissions.owns(database.ownerId));
    const canEditSource = permissions.canManage && ownsDatabase;
    return <main className="access-page workspace-list-page" aria-label="管理来源">
        <div className="access-mode-bar"><Button asChild variant="ghost"><Link to="/glrich/datamanagement"><ArrowLeft size={15} />数据集</Link></Button><div role="group" aria-label="数据来源类型">{([['db', '数据库'], ['file', '文件来源'], ['http', 'HTTP 请求']] as const).map(([value, label]) => <Button key={value} size="sm" aria-pressed={type === value} variant={type === value ? 'secondary' : 'ghost'} onClick={() => update({ sourceType: value, source: undefined, folder: undefined, page: undefined })}>{label}</Button>)}</div><Button size="sm" disabled={sourceResource.loading} onClick={reload}>刷新</Button></div>
        {permissions.permissions.error && <p className="form-error" role="alert">权限读取失败：{permissions.permissions.error} <Button size="sm" onClick={permissions.permissions.reload}>重试权限</Button></p>}
        <div className="access-library-layout"><aside className="access-sidebar"><div className="section-heading">
            <h2>{type === 'db' ? '数据库连接' : type === 'file' ? '文件来源' : 'HTTP 来源'}</h2>
            {permissions.canManage && type === 'db' && <IconButton label="新建数据库连接" onClick={() => setDbDialog('new')}><Plus size={15} /></IconButton>}
            {permissions.canManage && type === 'file' && <Button asChild size="sm">
                <Link to={'/glrich/dataaccess/import-file' + (sourceId ? '?' + new URLSearchParams({ source: sourceId }) : '')}>导入</Link>
            </Button>}
            {permissions.canManage && type === 'http' && <Button asChild size="sm">
                <Link to={'/glrich/api-datasource/create?' + new URLSearchParams({ from: 'dataaccess', ...(sourceId ? { source: sourceId } : {}) })}>新建 API 数据源</Link>
            </Button>}
        </div>
            {type === 'db' && <div className="access-database-filters">
                <Input aria-label="搜索数据库连接" placeholder="按名称或编码搜索…" value={dbKeyword} onChange={event => update({ dbKeyword: event.target.value || undefined })} />
                <Select label="筛选数据库类型" value={dbType} options={[{ value: 'all', label: '全部数据库类型' }, ...databaseTypes.map(([value, label]) => ({ value, label }))]} onValueChange={value => update({ dbType: value === 'all' ? undefined : value })} />
            </div>}
            {type === 'http' ? <HttpSourceList sources={httpSources.data || undefined} selected={sourceId} loading={httpSources.loading} error={httpSources.error} retry={httpSources.reload} select={source => update({ source: source || undefined, folder: undefined, page: undefined })} /> : sourceResource.loading ? <Spinner label="读取数据来源" /> : sourceResource.error ? <EmptyState title="来源读取失败" description={sourceResource.error} action={<Button onClick={sourceResource.reload}>重试</Button>} /> : <div className="access-source-list">
                {type === 'db' ? visibleDatabases.map(item => <button className="access-source" key={item.id} aria-pressed={sourceId === item.id} onClick={() => update({ source: item.id, folder: undefined, page: undefined })}><Database size={16} /><span>{item.dbName}<small>{item.dbCode} · {item.dbType.toUpperCase()} · {item.database}{item.status === 1 ? '' : ' · 已禁用'}</small></span></button>) : files.data?.map(item => <button className="access-source" key={item.id} aria-pressed={sourceId === item.id} onClick={() => update({ source: item.id, folder: undefined, page: undefined })}><FileSpreadsheet size={16} /><span>{item.sourceName}<small>{item.sheetCount} 个工作表 · {item.rowCount} 行</small></span></button>)}
                {!(type === 'db' ? visibleDatabases.length : files.data?.length) && <p className="muted">{type === 'db' && (keyword || dbType !== 'all') ? '没有匹配的数据库连接。' : '尚未添加此类来源。'}</p>}
            </div>}
            {chosen && <>{(database || file) && <details className="access-source-details"><summary>来源详情</summary><p className="muted">{database ? database.host + ':' + database.port : file?.fileName}</p></details>}
                {type !== 'http' && <div className="access-source-tools"><Button size="sm" onClick={() => setSchema(true)}>浏览表字段</Button>{canEditSource && <Button size="sm" onClick={() => setDbDialog(database!)}>编辑连接</Button>}{file && <Button size="sm" asChild><Link to={'/glrich/dataaccess/file/' + encodeURIComponent(file.id)}>管理文件来源</Link></Button>}</div>}
                {canEditSource && database && <DatabaseTest key={database.id} id={database.id} />}
            </>}
        </aside><section className="access-main access-section" aria-label="来源操作">
            <div className="section-heading"><h2>{database?.dbName || file?.sourceName || httpSource?.sourceName || '来源操作'}</h2></div>
            <div className="access-source-tools">
                {type === 'http' && <Button onClick={() => update({ manageHttpSources: '1' })}>HTTP 来源与认证</Button>}
                {permissions.canManage && chosen && <Button asChild variant="primary"><Link to={'/glrich/dataaccess/new?' + new URLSearchParams(Object.entries(scope).filter((entry): entry is [string, string] => Boolean(entry[1])))}>从此来源新建数据集</Link></Button>}
                {permissions.canManage && chosen && <Button onClick={() => setTransfer(true)}>导入 / 导出数据集</Button>}
                {permissions.canManage && type === 'db' && <>
                    <Button onClick={() => setDbTransfer('import')}>导入连接</Button>
                    <Button disabled={!databases.data?.length} onClick={() => setDbTransfer('export')}>导出连接</Button>
                </>}
                {database && ownsDatabase && <Button onClick={() => setSharing(database)}>分享连接</Button>}
                {file && permissions.owns(file.ownerId) && <Button onClick={() => setSharingFile(file)}>分享文件来源</Button>}
                {database && canEditSource && <Button onClick={() => setRemoving(database)}>删除连接</Button>}
                <Button onClick={() => setReceived(true)}>收到的分享</Button>
            </div>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
        </section></div>
        {dbDialog && <DatabaseDialog key={typeof dbDialog === 'string' ? dbDialog : dbDialog.id} source={dbDialog === 'new' ? undefined : dbDialog} close={() => setDbDialog(null)} saved={source => { setDbDialog(null); setSavedSource(source.id); reload(); }} />}
        {type === 'db' && permissions.canManage && dbTransfer === 'export' && <ExportSourcesDialog sources={databases.data || []} close={() => setDbTransfer(null)} />}
        {type === 'db' && permissions.canManage && dbTransfer === 'import' && <ImportSourcesDialog close={source => {
            setDbTransfer(null);
            if (source) { update({ source, folder: undefined, page: undefined, dbKeyword: undefined, dbType: undefined }); reload(); }
        }} />}
        {sharing && <DatabaseShares key={sharing.id} source={sharing} actor={permissions.user} close={() => setSharing(null)} />}
        {sharingFile && <SourceShares key={sharingFile.id} kind="file" source={{ id: sharingFile.id, name: sharingFile.sourceName }} actor={permissions.user} close={() => setSharingFile(null)} />}
        {received && <ReceivedAccesses actor={permissions.user} close={() => setReceived(false)} />}
        {type === 'http' && params.get('manageHttpSources') === '1' && <HttpSourcesDialog initialSourceId={sourceId} close={() => { update({ manageHttpSources: undefined }); reload(); }} />}
        {schema && (database || file) && <SchemaDialog key={sourceId} database={database} file={file} close={() => setSchema(false)} />}
        {transfer && accesses.loading && <Spinner label="读取数据集" />}
        {transfer && accesses.error && <p role="alert">{accesses.error} <Button onClick={accesses.reload}>重试</Button></p>}
        {transfer && accesses.data && chosen && permissions.canManage && <TransferDialog key={scopeKey} scope={scope} accesses={accesses.data || []} close={() => setTransfer(false)} changed={accesses.reload} />}
        {removing && <Dialog open onOpenChange={open => { if (!open && !action.busy) setRemoving(null); }}><DialogContent title="删除数据库连接" description="引用此连接的数据集将无法读取。"><p>确定删除「{removing.dbName}」？</p>{action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={() => setRemoving(null)}>取消</Button><Button variant="danger" disabled={action.busy} onClick={() => { void action.run(() => deleteDatabase(removing.id), () => { setRemoving(null); update({ source: undefined }); reload(); }); }}>确认删除</Button></div></DialogContent></Dialog>}
    </main>;
}
