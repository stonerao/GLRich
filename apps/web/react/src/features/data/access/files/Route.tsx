import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileSpreadsheet } from 'lucide-react';
import { Badge, Button, Dialog, DialogContent, EmptyState, Input, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { fetchFileTables } from '../../../../api/data-access';
import { downloadFileSource, fetchFileDependencies, fetchFileSource, fetchFileVersions, removeFileSource, type FileUpdateReceipt } from '../../../../api/file-sources';
import { useAuth } from '../../../../app/auth';
import { useWorkspacePermission } from '../../../../app/permissions';
import { useAction, useResource } from '../../useResource';
import { DraftGuard } from '../DraftGuard';
import { SchemaDialog } from '../SchemaDialog';
import { modelLibraryHref } from '../../models/source-navigation';
import { FileInfo } from './Info';
import { FileUpdate } from './Update';
import { fileWorkspace } from './navigation';
import { fileAccountRequest } from './session';
import '../styles.css';

export function FileSourceRoute() {
    const { sourceId = '' } = useParams();
    return <FileSourcePage key={sourceId} sourceId={sourceId} />;
}

function FileSourcePage({ sourceId }: { sourceId: string }) {
    const navigate = useNavigate(), location = useLocation(), [revision, setRevision] = useState(0), [tab, setTab] = useState('overview'), [pendingTab, setPendingTab] = useState(''), [schema, setSchema] = useState(false), [remove, setRemove] = useState(false), [confirmName, setConfirmName] = useState(''), [deleted, setDeleted] = useState(false), [notice, setNotice] = useState('');
    const [work, setWork] = useState({ dirty: false, busy: false }), guard = useCallback((dirty: boolean, busy: boolean) => setWork(previous => previous.dirty === dirty && previous.busy === busy ? previous : { dirty, busy }), []), reload = useCallback(() => setRevision(value => value + 1), []);
    const fileChanged = useCallback((receipt?: FileUpdateReceipt) => { if (receipt) setNotice('已更新到 v' + receipt.versionNumber + ' · ' + receipt.rowsBefore + ' → ' + receipt.rowsAfter + ' 行 · 跳过重复 ' + receipt.rowsDuplicated + ' 行'); reload(); }, [reload]);
    const permission = useWorkspacePermission(), { user } = useAuth(), action = useAction();
    const actor = permission.actor;
    const resource = useResource(sourceId + ':' + revision, signal => fileAccountRequest(actor, async () => {
        const [source, tables, versions, dependencies] = await Promise.all([
            fetchFileSource(sourceId, signal), fetchFileTables(sourceId, signal),
            fetchFileVersions(sourceId, signal), fetchFileDependencies(sourceId, signal)
        ]);
        return { source, tables, versions, dependencies };
    }), !permission.identityChanged);
    useEffect(() => { if (deleted && !action.busy) navigate(fileWorkspace(location), { replace: true }); }, [deleted, action.busy, navigate, location]);
    if (permission.identityChanged) return <EmptyState title="登录状态已变化" description={permission.error} />;
    if (resource.loading) return <div className="list-loading"><Spinner showLabel label="读取文件来源" /></div>;
    if (resource.error || !resource.data) return <EmptyState title="文件来源无法读取" description={resource.error} action={<Button onClick={reload}>重新读取</Button>} />;
    const { source, tables, versions, dependencies } = resource.data;
    const writable = permission.allows('datamanagement:manage') &&
        (user?.isSuperAdmin === true || user?.isSuperAdmin === 1 || source.ownerId === user?.id);
    const activeTab = tab === 'update' && !writable ? 'overview' : tab;
    const busy = action.busy || work.busy, hasReferences = dependencies.accesses + dependencies.models + dependencies.folders > 0;
    const changeTab = (next: string) => { if (busy) return; if (work.dirty && next !== tab) setPendingTab(next); else setTab(next); };
    const download = (version?: number) => { void action.run(() => fileAccountRequest(actor, () => downloadFileSource(source, version))); };
    return <main className="access-page workspace-agent-clearance"><header className="page-heading"><div><Link className="access-back" to={fileWorkspace(location, source.id)}><ArrowLeft size={15} />文件来源</Link><h1>{source.sourceName}</h1><p>{source.fileName} · {source.sheetCount} 个工作表 · {source.rowCount} 行 · v{source.currentVersion} <Badge tone={source.status === 1 ? 'success' : 'neutral'}>{source.status === 1 ? '已启用' : '已停用'}</Badge></p></div><div className="access-actions"><Button disabled={busy || work.dirty} onClick={reload}>刷新来源</Button><Button disabled={busy} onClick={() => download()}><Download size={15} />导出当前数据</Button>{writable && <Button variant="ghost" disabled={busy || work.dirty} onClick={() => setRemove(true)}>删除文件来源</Button>}</div></header>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {permission.error && <p className="form-error" role="alert">权限读取失败：{permission.error}<Button size="sm" onClick={permission.retry}>重试权限</Button></p>}
        {notice && <p className="file-update-notice" role="status">{notice}</p>}
        <Tabs value={activeTab} onValueChange={changeTab}><TabsList aria-label="文件来源管理"><TabsTrigger value="overview" disabled={busy}>工作表与信息</TabsTrigger>{writable && <TabsTrigger value="update" disabled={busy}>替换 / 追加</TabsTrigger>}<TabsTrigger value="versions" disabled={busy}>版本记录</TabsTrigger></TabsList>
            <TabsContent value="overview"><section className="access-section"><div className="section-heading"><h2>已导入工作表</h2><Button onClick={() => setSchema(true)}>浏览表字段</Button></div><div className="access-table-scroll"><table className="project-table"><thead><tr><th>工作表</th><th>行数</th><th>字段</th><th>业务主键</th><th>数据集</th></tr></thead><tbody>{tables.map(table => <tr key={table.id}><td><FileSpreadsheet size={15} /> {table.sheetName}<small className="access-code">{table.tableName}</small></td><td>{table.rowCount}</td><td>{table.columnCount}</td><td>{String(table.primaryKey || '未设置')}</td><td><Link to={modelLibraryHref('file', source.id)}>查看数据集</Link></td></tr>)}</tbody></table></div></section><FileInfo key={source.id + ':' + revision} source={source} actor={actor} writable={writable} changed={reload} guard={guard} /></TabsContent>
            {writable && <TabsContent value="update"><FileUpdate key={source.id + ':' + revision} source={source} actor={actor} tables={tables} changed={fileChanged} guard={guard} /></TabsContent>}
            <TabsContent value="versions"><section className="access-section"><h2>版本记录</h2><p className="muted">数据更新生成新版本；来源名称和备注编辑不改变数据版本。启用过备份的历史版本可下载。</p><div className="access-table-scroll"><table className="project-table"><thead><tr><th>版本</th><th>操作 / 文件</th><th>前后行数</th><th>导入 / 去重跳过</th><th>时间</th><th>状态</th><th>备份</th></tr></thead><tbody>{versions.map(version => <tr key={version.id}><td>v{version.versionNumber}{version.versionNumber === source.currentVersion ? ' · 当前' : ''}</td><td>{({ IMPORT: '首次导入', APPEND: '追加', REPLACE: '覆盖' } as Record<string, string>)[version.operationType] || version.operationType}<small className="access-code">{version.fileName}</small></td><td>{version.rowsBefore ?? '—'} → {version.rowsAfter ?? '—'}</td><td>{version.rowsAffected} / {version.rowsDuplicated ?? '—'}</td><td>{new Date(version.createdAt).toLocaleString('zh-CN', { hour12: false })}</td><td>{version.operationStatus === 'SUCCESS' ? '成功' : version.operationStatus}{version.errorMessage && <p className="form-error">{version.errorMessage}</p>}</td><td>{version.backupAvailable ? <Button size="sm" disabled={busy} onClick={() => download(version.versionNumber)}>下载 v{version.versionNumber} 备份</Button> : '未备份'}</td></tr>)}</tbody></table></div></section></TabsContent>
        </Tabs>
        {schema && <SchemaDialog file={source} close={() => setSchema(false)} />}
        {pendingTab && <Dialog open onOpenChange={open => { if (!open) setPendingTab(''); }}><DialogContent title="放弃当前文件配置？" description="切换区域将放弃未保存的修改。"><div className="dialog-actions"><Button onClick={() => setPendingTab('')}>继续编辑</Button><Button variant="danger" onClick={() => { guard(false, false); setTab(pendingTab); setPendingTab(''); }}>放弃并切换</Button></div></DialogContent></Dialog>}
        {remove && writable && <Dialog open onOpenChange={open => { if (!open && !busy) { setRemove(false); setConfirmName(''); } }}><DialogContent title="删除文件来源" description="将删除此来源的导入数据、版本记录与备份。"><p>接入 {dependencies.accesses} 项 · 模型 {dependencies.models} 项 · 文件夹 {dependencies.folders} 项</p>{hasReferences ? <p className="form-error">请先移除引用此来源的接入、模型和文件夹。</p> : <><p>输入来源名称「{source.sourceName}」确认删除。</p><Input aria-label="确认删除文件来源名称" value={confirmName} disabled={busy} onChange={event => setConfirmName(event.target.value)} /></>}{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={busy} onClick={() => { setRemove(false); setConfirmName(''); }}>取消删除</Button><Button variant="danger" disabled={busy || hasReferences || confirmName !== source.sourceName} onClick={() => { void action.run(() => fileAccountRequest(actor, () => removeFileSource(source.id, source.currentVersion)), () => setDeleted(true)); }}>确认删除文件来源</Button></div></DialogContent></Dialog>}
        <DraftGuard dirty={work.dirty && !deleted} busy={busy && !deleted} />
    </main>;
}
