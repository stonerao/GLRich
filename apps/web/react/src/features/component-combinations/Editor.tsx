import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ContainerViewport } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Input, NumericField, SaveStatus, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { readToken } from '../../api/client';
import { WorkspaceHeaderActions } from '../../app/WorkspaceHeaderActions';
import { ComponentLibrary } from '../../editors/screen/ComponentLibrary';
import { Inspector } from '../../editors/screen/Inspector';
import { SceneTimeDraftNotice, SceneTimeDraftProvider, useSceneTimeDrafts } from '../../editors/screen/components/Webgl/Controls/SceneTimeController/drafts';
import { useInspectorInputGuard } from '../../editors/screen/useInspectorInputGuard';
import { PointDraftNavigation, useEditorLogout, usePageDraftRegistration, useStagedDraftRegistration } from '../../editors/screen/plan/points/navigation';
import { LayersPanel } from '../../editors/screen/LayersPanel';
import { ScreenCanvas, type CanvasContextTarget } from '../../editors/screen/ScreenCanvas';
import { SelectionActions, SelectionContextMenu } from '../../editors/screen/SelectionActions';
import { useScreenCommands } from '../../editors/screen/useScreenCommands';
import { baseProfileKey } from '../../editors/screen/profiles/model';
import { createResolutionSession } from '../../editors/screen/profiles/session';
import { useAction, useResource } from '../data/useResource';
import { assertActor } from '../organization/authority';
import { fetchCombination, publishCombination, type ComponentCombination } from './api';
import { definitionFromDocument } from './model';
import { canEditCombination, useCombinationAuthority, type CombinationAuthority } from './permissions';
import { CombinationPreview } from './Preview';
import { createCombinationSession } from './session';
import { combinationEditorHost } from './agent';
import { useCombinationDetails } from './panel';
import { useAgent, useAgentHost } from '../agent/Provider';
import type { AgentSnapshot } from '@w3d/agent-react/core/types';
import '../../editors/screen/screen.css';
import './style.css';

const noSubscribe = () => () => undefined, noSnapshot = () => null;
function CombinationEditor(props: { value: ComponentCombination; authority: CombinationAuthority }) {
    return <PointDraftNavigation><SceneTimeDraftProvider><CombinationEditorContent {...props} /></SceneTimeDraftProvider></PointDraftNavigation>;
}

function CombinationEditorContent({ value, authority }: { value: ComponentCombination; authority: CombinationAuthority }) {
    const sceneTimeDrafts = useSceneTimeDrafts();
    const [actor] = useState(readToken), permission = useRef(false), mount = useRef(0), live = useRef(true), manualBusy = useRef(false);
    permission.current = canEditCombination(authority, value);
    const [controller] = useState(() => createCombinationSession(value, actor, () => permission.current));
    const viewports = useRef<ReadonlyMap<string, ContainerViewport>>(new Map());
    const [session] = useState(() => createResolutionSession(controller.session, baseProfileKey, undefined, () => viewports.current));
    const onContainerViewportsChange = useCallback((next: ReadonlyMap<string, ContainerViewport>) => { viewports.current = next; }, []);
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const [error, setError] = useState(''), [preview, setPreview] = useState(false), [notice, setNotice] = useState(''), [left, setLeft] = useState('components'), action = useAction();
    const root = useRef<HTMLElement>(null), panel = useCombinationDetails(setError), [context, setContext] = useState<CanvasContextTarget | null>(null);
    const inspectorInputs = useInspectorInputGuard(root);
    const prepareSave = useCallback(() => { inspectorInputs.prepare(); sceneTimeDrafts.prepareSave(); }, [inspectorInputs.prepare, sceneTimeDrafts.prepareSave]);
    const agent = useAgent(), client = agent?.client;
    const agentState = useSyncExternalStore<AgentSnapshot | null>(client?.subscribe || noSubscribe, client?.getSnapshot || noSnapshot);
    const agentBusy = Boolean(agentState?.submitting || agentState?.executing || agentState?.applyingArtifact || agentState?.restoring || agentState?.stopping || agentState?.approving || agentState?.continuing || agentState?.pending || agentState?.pendingContinuation);
    manualBusy.current = snapshot.saveState === 'saving' || snapshot.committing || action.busy;
    const busy = manualBusy.current || agentBusy || snapshot.agentExecuting, editable = permission.current;
    const requestLogout = useEditorLogout(actor, setError);
    usePageDraftRegistration(session, () => busy);
    useStagedDraftRegistration(() => sceneTimeDrafts.hasPending() || inspectorInputs.hasPending(), () => { sceneTimeDrafts.discardAll(); inspectorInputs.discard(); }, busy);
    const host = combinationEditorHost({ id: value.id, actor, controller, current: () => live.current, editable: () => permission.current }, () => manualBusy.current, prepareSave);
    useAgentHost(host);
    const commands = useScreenCommands(session, setError, busy || !editable, prepareSave, inspectorInputs.prepare);
    useEffect(() => { if (busy || !editable) setContext(null); }, [busy, editable]);
    useEffect(() => {
        live.current = true;
        const generation = ++mount.current;
        return () => { live.current = false; queueMicrotask(() => { if (mount.current === generation) session.dispose(); }); };
    }, [session]);
    const changeCanvas = (key: string, value: string | number) => session.execute({ label: '修改组合画布' }, draft => { draft.editCanvasConfig[key] = value; });
    const commitCanvas = (key: string, value: number) => {
        try { changeCanvas(key, value); setError(''); return true; }
        catch (reason) { setError(reason instanceof Error ? reason.message : '修改组合画布失败'); return false; }
    };
    const saved = controller.getSaved();
    return <main ref={root} className="screen-workspace combination-editor" data-busy={busy || undefined} data-details-resizing={panel.resizing || undefined}>
        <header className="combination-editor-header"><Link to="/glrich/component-combination">返回组件组合</Link><Button size="sm" variant="ghost" aria-controls="combination-details" aria-expanded={!panel.collapsed} disabled={busy} onClick={panel.toggle}>{panel.collapsed ? '展开属性' : '收起属性'}</Button><Input aria-label="画布组合名称" value={String(snapshot.document.editCanvasConfig.projectName || '')} disabled={busy || !editable} maxLength={120} onChange={event => commands.run(() => changeCanvas('projectName', event.target.value))} /><span className="muted">v{saved.version} · {saved.status === 'published' ? '已发布' : '草稿'}</span><SaveStatus state={snapshot.saveState} error={snapshot.error?.message} />
            <div className="combination-actions"><Button disabled={busy || !editable || !client} onClick={() => {
                setError('');
                try { agent?.open(host.key); void client?.prepareCombination('请为当前组合生成可复用的二维组件组合草稿，默认替换当前内容。').catch(reason => setError(reason instanceof Error ? reason.message : '无法打开组合 Agent')); }
                catch (reason) { setError(reason instanceof Error ? reason.message : '无法打开组合 Agent'); }
            }}>用 Agent 生成组合</Button><Button disabled={busy} onClick={() => { try { prepareSave(); setError(''); setPreview(true); } catch (reason) { setError(reason instanceof Error ? reason.message : '预览前检查失败'); } }}>预览组合</Button><Button disabled={busy || !editable} onClick={() => { try { prepareSave(); setError(''); void session.save().catch(() => undefined); } catch (reason) { setError(reason instanceof Error ? reason.message : '保存前检查失败'); } }}>保存组合</Button><Button variant="primary" disabled={busy || !editable || !snapshot.document.componentList.length} onClick={() => {
                setError('');
                void action.run(async () => {
                    prepareSave();
                    assertActor(actor, permission.current);
                    await session.save();
                    assertActor(actor, permission.current);
                    const published = await publishCombination(value.id, controller.getSaved().revisionToken);
                    assertActor(actor, permission.current);
                    return published;
                }, published => { controller.acceptPublished(published); setNotice('组合已发布。'); });
            }}>保存并发布组合</Button></div>
            <WorkspaceHeaderActions requestLogout={requestLogout} />
        </header>
        <div className="combination-actions combination-editor-toolbar" role="toolbar" aria-label="组合编辑工具栏"><Button size="sm" disabled={busy || !editable || !snapshot.canUndo} onClick={() => commands.run(session.undo)}>撤销</Button><Button size="sm" disabled={busy || !editable || !snapshot.canRedo} onClick={() => commands.run(session.redo)}>重做</Button>{editable && <SelectionActions session={session} snapshot={snapshot} commands={commands} disabled={busy} />}</div>
        {notice && <p className="muted" role="status">{notice}</p>}{error && <p className="form-error" role="alert">{error}</p>}{snapshot.error && <p className="form-error" role="alert">{snapshot.error.message}</p>}{action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="combination-editor-grid" style={{ '--combination-details-width': (panel.collapsed ? 0 : editable ? panel.width : 250) + 'px' } as CSSProperties}>
            {editable && <aside className="screen-tree"><Tabs value={left} onValueChange={setLeft}><TabsList aria-label="组合左侧面板"><TabsTrigger value="components">组件库</TabsTrigger><TabsTrigger value="layers">图层</TabsTrigger></TabsList><TabsContent value="components"><fieldset disabled={busy}><ComponentLibrary session={session} run={commands.run} allowed={key => key !== 'W3DEditor'} disabled={busy} /></fieldset></TabsContent><TabsContent value="layers"><LayersPanel session={session} snapshot={snapshot} run={commands.run} commands={commands} disabled={busy} /></TabsContent></Tabs></aside>}
            <ScreenCanvas document={snapshot.document} session={editable ? session : undefined} selection={snapshot.selection} onError={setError} eventsEnabled={false} disabled={busy} onContainerViewportsChange={onContainerViewportsChange} onContextMenu={editable && !busy ? setContext : undefined} />
            <div id="combination-details" className="combination-details" hidden={panel.collapsed}>{editable && <div className="combination-details-resize" role="separator" aria-label="调整组合属性面板宽度" aria-orientation="vertical" aria-valuemin={300} aria-valuemax={600} aria-valuenow={panel.width} tabIndex={busy ? -1 : 0} {...panel.resizeProps} />}
                {editable ? snapshot.selection.length ? <Inspector key={inspectorInputs.epoch} session={session} snapshot={snapshot} onError={setError} disabled={busy} prepareInput={inspectorInputs.prepare} /> : <aside key={inspectorInputs.epoch} className="screen-inspector"><h2>组合画布</h2><SceneTimeDraftNotice session={session} run={commands.run} />{(['width', 'height'] as const).map(key => <FieldRow key={key} label={key === 'width' ? '宽度' : '高度'}><NumericField aria-label={'组合画布' + (key === 'width' ? '宽度' : '高度')} value={Number(snapshot.document.editCanvasConfig[key])} min={1} max={10000} disabled={busy} onValueCommit={number => number !== null && commitCanvas(key, number)} /></FieldRow>)}</aside> : <EmptyState title="组合查看模式" description="管理组合需要对应权限和所有者身份。" />}
            </div>
        </div>
        <SelectionContextMenu context={context} label="组合画布快捷菜单" onContextChange={setContext}
            restoreFocus={() => root.current?.querySelector<HTMLElement>('.screen-canvas-host')?.focus({ preventScroll: true })}
            session={session} snapshot={snapshot} commands={commands} disabled={busy || !editable} />
        {preview && <Dialog open onOpenChange={setPreview}><DialogContent title="当前组合预览" description="使用当前画布内容生成真实组件预览。" className="combination-preview-dialog"><CombinationPreview definition={definitionFromDocument(saved.definition, snapshot.document)} name={String(snapshot.document.editCanvasConfig.projectName || saved.name)} /></DialogContent></Dialog>}
    </main>;
}
export function CombinationEditorRoute() {
    const { id = '' } = useParams(), authority = useCombinationAuthority();
    const current = useResource(id + ':' + authority.userId + ':' + readToken(), signal => fetchCombination(id, signal));
    if (current.loading) return <Spinner showLabel label="加载组件组合画布" />;
    if (current.error || !current.data) return <EmptyState title="无法打开组件组合" description={current.error} action={<Button onClick={current.reload}>重新加载</Button>} />;
    return <CombinationEditor key={id + ':' + authority.userId + ':' + readToken()} value={current.data} authority={authority} />;
}
