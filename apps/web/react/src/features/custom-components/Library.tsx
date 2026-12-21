import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Boxes, Code2, Plus, Search } from 'lucide-react';
import { locateComponents, type ScreenSession } from '@w3d/screen-core';
import { Badge, Button, Dialog, DialogContent, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { readEditorStorage } from '../../shared/editor-storage';
import { synchronizeCustomInstances } from '../../editors/screen/custom/library';
import { useAction, useResource } from '../data/useResource';
import { customAccountRequest, deleteCustomComponent, fetchCustomComponent, fetchCustomComponents, fetchCustomVersions, importCustomComponents, publishCustomComponent } from './api';
import { CreateDialog } from './CreateDialog';
import { CustomEditor } from './Editor';
import { canEditCustom, useCustomAuthority, type CustomAuthority } from './permissions';
import { hashCustomSource, hashCustomState, normalizeManifest, type CustomComponent } from './source';
import { CustomVersions } from './Versions';
import { DraftGuard } from '../data/access/DraftGuard';
import { LibraryPendingProvider, useLibraryPending, type LibraryPendingRegistry } from './pending';
import './style.css';

function SyncDialog({ session, component, close }: { session: ScreenSession; component: CustomComponent; close: () => void }) {
    const [base] = useState(() => session.getSnapshot().document), [actor] = useState(readToken), [error, setError] = useState(''), source = useResource(component.id, signal => fetchCustomComponent(component.id, signal));
    const count = locateComponents(base).filter(item => item.component.option.componentId === component.id).length;
    const draft = source.data?.status === 'draft' ? source.data : null;
    const matchingVersions = useResource(draft?.updatedAt ?? '', async signal => {
        if (!draft) return [];
        const versions = await fetchCustomVersions(draft.id, signal);
        const digest = await hashCustomSource(draft);
        const matches = await Promise.all(versions.map(async version => ({ version: version.version, matches: await hashCustomSource(version) === digest })));
        return matches.filter(item => item.matches).map(item => 'v' + item.version);
    }, Boolean(draft?.version));
    const versionLabel = matchingVersions.data?.join('、');
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="同步当前画布实例" description="同步组件名称、源码与能力声明，保留每个实例的数据、外观、请求和事件；形成一次可撤销操作，随后保存页面。"><p>当前画布有 {count} 个「{component.name}」实例。</p>{source.loading || matchingVersions.loading ? <Spinner label="读取待同步源码" /> : source.error ? <p className="form-error" role="alert">{source.error}</p> : <p className="muted">{source.data?.status === 'published' ? `将同步已发布的 v${source.data.version} 源码。` : versionLabel ? `将同步当前保存的草稿源码，内容与 ${versionLabel} 一致。` : '将同步服务端当前保存的草稿源码。'}{matchingVersions.error && ' 历史版本对照暂不可用。'}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消同步</Button><Button variant="primary" disabled={!source.data || !count || matchingVersions.loading} onClick={() => { try { synchronizeCustomInstances(session, base, source.data!, actor); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '同步失败'); } }}>确认同步 {count} 个实例</Button></div>
    </DialogContent></Dialog>;
}

function ImportDialog({ close, imported }: { close: () => void; imported: (values: CustomComponent[]) => void }) {
    const [selection, setSelection] = useState<{ items: Parameters<typeof importCustomComponents>[0]; requestId: string } | null>(null);
    const [actor] = useState(readToken), action = useAction(), file = useRef<HTMLInputElement>(null), items = selection?.items ?? [];
    useLibraryPending(items.length > 0, action.busy);
    const load = (read: () => string | Promise<string>) => {
        setSelection(null);
        void action.run(async () => {
            const input: unknown = JSON.parse(await read());
            if (!Array.isArray(input)) throw Error('导入内容必须是组件数组');
            const entries = input.map((item: Partial<CustomComponent>) => {
                if (!item || typeof item.name !== 'string' || !item.name.trim()) throw Error('每个组件必须具有名称');
                return { name: item.name.trim(), description: item.description || '', template: typeof item.template === 'string' ? item.template : '<div></div>',
                    script: typeof item.script === 'string' ? item.script : '', style: typeof item.style === 'string' ? item.style : '', manifest: normalizeManifest(item.manifest), previewImage: item.previewImage || '' };
            });
            return { items: entries, requestId: crypto.randomUUID() };
        }, setSelection);
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title="导入自定义组件" description="从本地缓存或 JSON 文件导入为新草稿，保留源码及运行方式。">
        <div className="custom-library-actions"><Button disabled={action.busy} onClick={() => load(() => readEditorStorage('customComponents') || '[]')}>读取旧本地缓存</Button>
            <Button disabled={action.busy} onClick={() => file.current?.click()}>选择组件 JSON</Button>
            <input ref={file} hidden type="file" accept="application/json,.json" disabled={action.busy} onChange={event => {
                const selected = event.target.files?.[0]; if (selected) load(() => selected.text()); event.target.value = '';
            }} />
        </div>
        <p>待导入 {items.length} 个组件</p><ul className="custom-import-list">{items.map((item, index) => <li key={index}>{item.name}</li>)}</ul>{action.error && <p role="alert" className="form-error">{action.error}</p>}
        <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消导入</Button><Button variant="primary" disabled={action.busy || !items.length} onClick={() => {
            if (selection) void action.run(() => customAccountRequest(actor, () => importCustomComponents(selection.items, selection.requestId)), values => { imported(values); close(); });
        }}>导入为草稿</Button></div><DraftGuard dirty={items.length > 0} busy={action.busy} discard={close} />
    </DialogContent></Dialog>;
}

export function CustomLibrary({ authority, session, initialEditId = '', editorClosed }: { authority: CustomAuthority; session?: ScreenSession; initialEditId?: string; editorClosed?: () => void }) {
    const [keyword, setKeyword] = useState(''), [status, setStatus] = useState('all'), [revision, refresh] = useState(0), [editing, setEditing] = useState(initialEditId), [create, setCreate] = useState(false), [importing, setImporting] = useState(false), [versions, setVersions] = useState<CustomComponent | null>(null), [sync, setSync] = useState<CustomComponent | null>(null), [confirm, setConfirm] = useState<{ component: CustomComponent; action: 'publish' | 'delete'; actor: string } | null>(null), [notice, setNotice] = useState(''), action = useAction();
    const location = useLocation(), [notifyEditorClosed, setNotifyEditorClosed] = useState<{ id: string; afterKey?: string } | null>(null);
    useLibraryPending(false, action.busy);
    useEffect(() => { setEditing(initialEditId); }, [initialEditId]);
    useEffect(() => { if (!editing && notifyEditorClosed && (!notifyEditorClosed.afterKey || notifyEditorClosed.afterKey !== location.key)) { setNotifyEditorClosed(null); if (initialEditId === notifyEditorClosed.id) editorClosed?.(); } }, [editing, notifyEditorClosed, editorClosed, initialEditId, location.key]);
    const list = useResource(JSON.stringify([keyword, status, revision, authority.userId]), signal => fetchCustomComponents({ keyword, ...(status === 'all' ? {} : { status }) }, signal));
    const current = useResource(editing + ':' + authority.userId, signal => fetchCustomComponent(editing, signal), Boolean(editing));
    const reload = () => refresh(value => value + 1), closeEditor = () => { setEditing(''); if (editorClosed) setNotifyEditorClosed({ id: editing }); }, discardEditor = () => { setEditing(''); if (editorClosed) setNotifyEditorClosed({ id: editing, afterKey: location.key }); }, changed = (value: CustomComponent) => { reload(); setNotice('「' + value.name + '」已更新。' + (session ? '可同步到当前画布实例。' : '')); };
    return <main className={session ? 'custom-library' : 'custom-library workspace-list-page'} aria-label="自定义组件">{action.busy && <DraftGuard dirty={false} busy />}
        <div className="custom-library-filter workspace-list-toolbar"><div className="search-field"><Search size={15} /><Input aria-label="搜索自定义组件" placeholder="搜索组件名称或描述…" value={keyword} onChange={event => setKeyword(event.target.value)} /></div><Select label="筛选自定义组件状态" value={status} options={[{ value: 'all', label: '全部状态' }, { value: 'draft', label: '草稿' }, { value: 'published', label: '已发布' }]} onValueChange={setStatus} /><div className="workspace-list-actions"><Button disabled={list.loading} onClick={reload}>刷新组件列表</Button><Button disabled={!authority.canManage || action.busy} onClick={() => setImporting(true)}>导入组件</Button><Button variant="primary" disabled={!authority.canManage || action.busy} onClick={() => setCreate(true)}><Plus size={16} />新建组件</Button></div></div>
        {notice && <p className="muted" role="status">{notice}</p>}{!authority.canManage && <p className="muted">当前为查看模式，管理组件需要相应权限。</p>}
        <section className="custom-library-results" aria-label="自定义组件列表" aria-busy={list.loading}>{list.loading ? <Spinner showLabel label="读取自定义组件" /> : list.error ? <EmptyState title="组件读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> : !list.data?.length ? <EmptyState title="暂无匹配的自定义组件" description="调整筛选，或创建可复用组件。" /> : <div className="custom-library-grid">{list.data.map(component => <article className="custom-library-card" key={component.id}>
            <button className="custom-component-cover" aria-label={'打开组件 ' + component.name} onClick={() => setEditing(component.id)}>{component.previewImage ? <img src={component.previewImage} alt={component.name + '预览'} /> : <Boxes size={42} />}</button><div className="custom-library-card-body"><div className="custom-component-title"><h2>{component.name}</h2><Badge tone={component.status === 'published' ? 'success' : 'neutral'}>{component.status === 'published' ? '已发布' : component.status === 'archived' ? '已归档' : '草稿'}</Badge></div><p>{component.description || '暂无描述'}</p><small>v{component.version} · {new Date(component.updatedAt).toLocaleString('zh-CN')}</small>
            <div className="custom-library-card-actions"><Button size="sm" onClick={() => setEditing(component.id)}><Code2 size={14} />{canEditCustom(authority, component) ? '编辑组件' : '查看组件'}</Button><Button size="sm" variant="ghost" onClick={() => setVersions(component)}>版本记录</Button>{canEditCustom(authority, component) && <><Button size="sm" disabled={action.busy} onClick={() => setConfirm({ component, action: 'publish', actor: readToken() })}>发布组件</Button><Button size="sm" variant="ghost" disabled={action.busy} onClick={() => setConfirm({ component, action: 'delete', actor: readToken() })}>删除组件</Button></>}{session && <Button size="sm" onClick={() => setSync(component)}>同步画布实例</Button>}</div>
        </div></article>)}</div>}</section>
        {create && <CreateDialog close={() => setCreate(false)} created={value => { setCreate(false); reload(); setEditing(value.id); }} />}{importing && <ImportDialog close={() => setImporting(false)} imported={values => { setNotice(`已导入 ${values.length} 个组件草稿。`); reload(); }} />}
        {editing && (current.data ? <CustomEditor key={editing} component={current.data} authority={authority} close={closeEditor} discardNavigation={discardEditor} changed={changed} openRelated={setEditing} /> : <Dialog open onOpenChange={open => { if (!open) closeEditor(); }}><DialogContent title="读取组件">{current.loading ? <Spinner label="读取组件源码" /> : <EmptyState title="组件暂时不可用" description={current.error} action={<Button onClick={current.reload}>重试</Button>} />}</DialogContent></Dialog>)}
        {versions && <CustomVersions component={versions} authority={authority} close={() => setVersions(null)} changed={changed} />}{sync && session && <SyncDialog component={sync} session={session} close={() => setSync(null)} />}
        {confirm && <Dialog open onOpenChange={open => { if (!open && !action.busy) setConfirm(null); }}><DialogContent title={confirm.action === 'delete' ? '删除自定义组件' : '发布自定义组件'} description={confirm.action === 'delete' ? '将删除组件库条目及版本。已嵌入画布的实例可继续运行。' : '发布已保存草稿并生成版本快照。如草稿已变化，请刷新后重新确认。'}><p>确认{confirm.action === 'delete' ? '删除' : '发布'}「{confirm.component.name}」？</p>{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={() => setConfirm(null)}>取消</Button><Button variant={confirm.action === 'delete' ? 'danger' : 'primary'} disabled={action.busy || !canEditCustom(authority, confirm.component)} onClick={() => {
            void action.run(async () => {
                if (confirm.action === 'delete') await customAccountRequest(confirm.actor, () => deleteCustomComponent(confirm.component.id));
                else {
                    const expectedStateHash = await hashCustomState(confirm.component);
                    await customAccountRequest(confirm.actor, () => publishCustomComponent(confirm.component.id, expectedStateHash));
                }
            }, () => { setNotice(confirm.action === 'delete' ? '组件已删除。' : '组件已发布，可从画布组件库添加。'); setConfirm(null); reload(); });
        }}>确认{confirm.action === 'delete' ? '删除组件' : '发布组件'}</Button></div></DialogContent></Dialog>}
    </main>;
}
export function CustomLibraryRoute() {
    const authority = useCustomAuthority(), [params, setParams] = useSearchParams();
    return <CustomLibrary authority={authority} initialEditId={params.get('editId') || ''} editorClosed={() => setParams(before => { const next = new URLSearchParams(before); next.delete('editId'); return next; }, { replace: true })} />;
}
export function CustomLibraryDialog({ session, initialEditId, close }: { session: ScreenSession; initialEditId?: string; close: () => void }) {
    const authority = useCustomAuthority(), registry = useMemo<LibraryPendingRegistry>(() => new Map(), []), [discard, setDiscard] = useState(false), [notice, setNotice] = useState('');
    const pending = () => [...registry.values()].map(item => item.current);
    const requestClose = () => {
        const entries = pending();
        if (entries.some(item => item.busy)) { setNotice('组件库操作正在进行，请等待完成后再关闭。'); return; }
        if (entries.some(item => item.dirty)) { setNotice(''); setDiscard(true); return; }
        close();
    };
    return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent className="custom-library-manager-dialog" title="画布组件库管理" description="管理组件草稿与版本，并按需同步到当前画布。">
        <LibraryPendingProvider registry={registry}><CustomLibrary authority={authority} session={session} initialEditId={initialEditId} /></LibraryPendingProvider>
        {notice && <p role="status">{notice}</p>}
        {discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃组件库草稿？" description="关闭组件库将丢弃尚未保存的源码或表单内容。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={() => { if (pending().some(item => item.busy)) { setDiscard(false); setNotice('组件库操作正在进行，请等待完成后再关闭。'); return; } close(); }}>放弃并关闭组件库</Button></div></DialogContent></Dialog>}
    </DialogContent></Dialog>;
}
