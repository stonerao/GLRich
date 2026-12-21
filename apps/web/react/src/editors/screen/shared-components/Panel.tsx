import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Box, ChevronRight, FileText, Layers3, Plus, Trash2 } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton } from '@w3d/ui';
import type { ScreenComponent, SharedComponentChange, SharedComponentSummary, SharedComponentUsage } from '@w3d/screen-core';
import { requestData } from '../../../api/client';
import type { Project } from '../../../api/projects';
import { useDetailsContent } from '../useDetailsContent';
import { AddToPagesDialog, type AddToPages } from './AddToPagesDialog';
import { withCurrentPageUsage } from './usage';
import './style.css';

export const SHARED_COMPONENT_DRAG_TYPE = 'application/x-glrich-shared-component';

export function useSharedComponents(project: Project, revision: number, page: { pageUid: string; pageName: string }, components: ScreenComponent[], onError: (message: string) => void) {
    const [items, setItems] = useState<SharedComponentSummary[]>([]);
    const { pageUid, pageName } = page;
    const projectId = project.id;
    const empty = project.hasSharedComponents === false && project.draftRevision === revision;
    const liveItems = useMemo(() => empty || !items.length
        ? [] : withCurrentPageUsage(items, pageUid, pageName, components), [empty, items, pageUid, pageName, components]);
    useEffect(() => {
        if (empty) return;
        const controller = new AbortController();
        void requestData<{ items: SharedComponentSummary[] }>('/project/shared-components', {
            params: { projectId }, signal: controller.signal,
        }).then(result => { if (!controller.signal.aborted) setItems(result.items); }).catch((reason: unknown) => {
            if (!controller.signal.aborted) onError(reason instanceof Error ? reason.message : '读取公共组件失败');
        });
        return () => controller.abort();
    }, [projectId, revision, onError, empty]);
    function updateItem(item: SharedComponentSummary) {
        setItems(previous => previous.some(value => value.id === item.id)
            ? previous.map(value => value.id === item.id ? item : value) : [...previous, item]);
    }
    return { items: liveItems, updateItem };
}

export function saveSharedComponent(projectId: string, expectedRevision: number, lockSessionId: string | undefined, change: SharedComponentChange) {
    return requestData<{ draftRevision: number; item: SharedComponentSummary }>('/project/shared-components', {
        method: 'POST', data: { projectId, expectedRevision, lockSessionId, change },
    });
}

interface SharedPanelActions {
    project: Project;
    currentPageUid: string;
    disabled: boolean;
    add: AddToPages;
    remove: (componentId: string, usage: SharedComponentUsage, onError?: (message: string) => void) => Promise<boolean>;
    openUsage: (usage: SharedComponentUsage) => void;
}

function SharedComponentRow({ item, project, currentPageUid, disabled, add, remove, openUsage }: SharedPanelActions & { item: SharedComponentSummary }) {
    const [choosing, setChoosing] = useState(false);
    const [removal, setRemoval] = useState<{ use: SharedComponentUsage; trigger: HTMLButtonElement } | null>(null);
    const details = useRef<HTMLDetailsElement>(null);
    const { mounted, onToggle } = useDetailsContent();
    const summary = useRef<HTMLElement>(null);
    const pages = new Map(item.usage.map(use => [use.pageUid, use]));
    const restoreSummary = () => summary.current?.focus({ preventScroll: true });
    return <li className="screen-shared-component-item">
        <details ref={details} onToggle={onToggle}>
            <summary ref={summary} className="screen-shared-component-row" title={item.name} draggable={!disabled} onDragStart={event => {
                event.dataTransfer.setData(SHARED_COMPONENT_DRAG_TYPE, item.id);
                event.dataTransfer.effectAllowed = 'copy';
            }}>
                <ChevronRight className="screen-shared-component-chevron" size={13} aria-hidden="true" />
                <Box size={15} aria-hidden="true" />
                <span className="screen-shared-component-name">{item.name}</span>
                <small>{pages.size} 页</small>
            </summary>
            {mounted && (pages.size ? <ul className="screen-shared-component-usage" aria-label="引用页面">{[...pages.values()].map(use => <li key={use.pageUid} className="screen-shared-component-page-row" data-current={use.pageUid === currentPageUid || undefined}>
                <button type="button" title={use.pageName} className="screen-shared-component-page"
                    onClick={() => openUsage(use)}><FileText size={13} aria-hidden="true" /><span>{use.pageName}</span></button>
                <IconButton className="screen-shared-component-remove" size="sm" variant="ghost" label={`从${use.pageName}移除${item.name}`} disabled={disabled}
                    onClick={event => {
                        if (use.pageUid === currentPageUid) {
                            void remove(item.id, use).then(removed => { if (removed) restoreSummary(); });
                        } else setRemoval({ use, trigger: event.currentTarget });
                    }}><Trash2 size={13} aria-hidden="true" /></IconButton>
            </li>)}</ul> : <p className="screen-shared-component-empty">暂无引用页面</p>)}
        </details>
        <IconButton className="screen-shared-component-add" variant="ghost" label={`添加${item.name}到页面`} disabled={disabled} onClick={() => setChoosing(true)}><Plus size={15} /></IconButton>
        {choosing && <AddToPagesDialog item={item} project={project} currentPageUid={currentPageUid} disabled={disabled} add={add} close={added => {
            if (added && details.current) details.current.open = true;
            setChoosing(false);
        }} />}
        {removal && <RemoveSharedUsageDialog name={item.name} pageName={removal.use.pageName} disabled={disabled}
            remove={onError => remove(item.id, removal.use, onError)} close={() => setRemoval(null)}
            restoreFocus={() => {
                if (removal.trigger.isConnected && !removal.trigger.disabled) removal.trigger.focus({ preventScroll: true });
                else restoreSummary();
            }} />}
    </li>;
}

function RemoveSharedUsageDialog({ name, pageName, disabled, remove, close, restoreFocus }: {
    name: string; pageName: string; disabled: boolean; remove: (onError: (message: string) => void) => Promise<boolean>;
    close: () => void; restoreFocus: () => void;
}) {
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const submit = async () => {
        setBusy(true);
        setError('');
        const removed = await remove(setError);
        setBusy(false);
        if (removed) close();
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
        <DialogContent title="移除公共组件引用" description={`从「${pageName}」移除「${name}」的引用？`} showClose={!busy}
            onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="screen-layer-dialog-actions">
                <Button variant="ghost" disabled={busy} onClick={close}>取消</Button>
                <Button variant="danger" loading={busy} disabled={disabled} onClick={() => { void submit(); }}>移除</Button>
            </div>
        </DialogContent>
    </Dialog>;
}

export function SharedComponentsPanel({ items, ...actions }: SharedPanelActions & { items: SharedComponentSummary[] }) {
    return <section className="screen-shared-components" aria-label="公共组件">
        <h3><Layers3 size={14} aria-hidden="true" />公共组件 <span>{items.length}</span></h3>
        {items.length ? <ul className="screen-shared-component-list">{items.map(item =>
            <SharedComponentRow key={item.id} item={item} {...actions} />)}</ul> : <p className="screen-shared-component-empty">右键选中的对象即可加入公共组件。</p>}
    </section>;
}

export function CreateSharedComponentDialog({ initialName, busy, close, save }: { initialName: string; busy: boolean; close: () => void; save: (name: string) => void }) {
    const [name, setName] = useState(initialName);
    const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim() && !busy) save(name.trim()); };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
        <DialogContent title="加入公共组件" description="当前选区会成为第一个引用。修改任一引用的内容并保存，即可同步到工程内的其他引用。">
            <form onSubmit={submit} className="screen-shared-component-form">
                <label>组件名称<input value={name} maxLength={100} autoFocus onChange={event => setName(event.target.value)} /></label>
                <Button type="submit" disabled={!name.trim() || busy}>{busy ? '正在加入…' : '加入公共组件'}</Button>
            </form>
        </DialogContent>
    </Dialog>;
}
