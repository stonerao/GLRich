import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Trash2, Workflow } from 'lucide-react';
import { record, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { migrateLegacyEventsToBlueprint, type ComponentEventBlueprint } from '@w3d/screen-core/blueprint';
import { Badge, Button, Dialog, DialogContent, IconButton, Panel, PanelBody, PanelHeader } from '@w3d/ui';
import { blueprintTriggers } from './model';
import { blueprintBranches, removeBlueprintBranch } from './branches';
import { commitBlueprint } from './commit';
import './style.css';

const Editor = lazy(() => import('./Editor').then((module) => ({ default: module.BlueprintEditor })));

type Request = {
    id: string;
    session: ScreenSession;
    graph: ComponentEventBlueprint;
    events: Record<string, unknown>;
    nodeId?: string;
    remove?: { id: string; label: string };
};

export function BlueprintPanel({
    component,
    session,
    disabled
}: {
    component: ScreenComponent;
    session: ScreenSession;
    disabled?: boolean;
}) {
    const [owner, setOwner] = useState<Request | null>(null);
    const [error, setError] = useState('');
    useEffect(() => setOwner(null), [component.id, session]);
    const graph = useMemo(() => migrateLegacyEventsToBlueprint(component, blueprintTriggers(component)), [component]);
    const branches = useMemo(() => blueprintBranches(graph), [graph]);
    const open = (nodeId?: string, remove?: Request['remove']) => {
        setError('');
        setOwner({ id: component.id, session, graph, events: record(component.events), nodeId, remove });
    };
    const remove = () => {
        if (!owner?.remove) return;
        try {
            const draft = structuredClone(owner.graph);
            removeBlueprintBranch(draft, owner.remove.id);
            commitBlueprint({ componentId: component.id, session, base: owner.events, graph: draft, disabled, label: '删除事件入口' });
            setOwner(null);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '删除事件失败');
        }
    };
    return (
        <Panel density="compact">
            <PanelHeader title="事件蓝图" actions={branches.length > 0 && <Badge>{branches.length} 个事件入口</Badge>} />
            <PanelBody className="screen-inspector-panel-body">
                <Button className="screen-inspector-primary-action" size="sm" disabled={disabled} onClick={() => open()}>
                    <Workflow size={14} aria-hidden="true" />编辑事件蓝图
                </Button>
                {branches.length === 0 ? <p className="muted blueprint-branches-empty">尚未配置事件入口</p> : (
                    <ul className="blueprint-branches" aria-label="事件入口列表">
                        {branches.map((branch) => (
                            <li key={branch.id}>
                                <Button className="blueprint-branch-open" variant="ghost" disabled={disabled} onClick={() => open(branch.eventNodeId)}>
                                    <span className="blueprint-branch-title">
                                        <strong>{branch.label}</strong>
                                        {branch.enabled === false && <Badge>已停用</Badge>}
                                    </span>
                                    <span>{branch.actionNames.join('、') || '尚未配置动作'}</span>
                                    {(branch.actionCount > 0 || branch.conditionCount > 0) &&
                                        <small>{branch.actionCount} 个动作 · {branch.conditionCount} 个条件 · {branch.targetCount} 个目标</small>}
                                </Button>
                                <IconButton size="sm" variant="ghost" disabled={disabled}
                                    label={'删除事件入口 ' + branch.label}
                                    onClick={() => open(undefined, { id: branch.id, label: branch.label })}>
                                    <Trash2 size={14} aria-hidden="true" />
                                </IconButton>
                            </li>
                        ))}
                    </ul>
                )}
            </PanelBody>
            {owner?.id === component.id && owner.session === session && (
                owner.remove ? (
                    <Dialog open onOpenChange={(value) => { if (!value) setOwner(null); }}>
                        <DialogContent title="删除事件入口" description={'确定删除“' + owner.remove.label + '”及其独有节点？其它事件共用的节点会保留，确认后可在画布撤销。'}>
                            {error && <p className="form-error" role="alert">{error}</p>}
                            <footer className="blueprint-actions">
                                <Button variant="secondary" onClick={() => setOwner(null)}>取消</Button>
                                <Button variant="danger" disabled={disabled} onClick={remove}>确认删除入口</Button>
                            </footer>
                        </DialogContent>
                    </Dialog>
                ) : (
                    <Suspense fallback={<p className="blueprint-panel-loading muted" role="status">正在加载蓝图编辑器…</p>}>
                        <Editor component={component} session={session} initial={owner} disabled={disabled} close={() => setOwner(null)} />
                    </Suspense>
                )
            )}
        </Panel>
    );
}
