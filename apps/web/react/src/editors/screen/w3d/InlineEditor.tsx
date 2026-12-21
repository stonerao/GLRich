import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createW3DSession, W3DEditor, type W3DSession, type W3DEditorHandle } from '@w3d/editor-w3d-react';
import { Button, Dialog, DialogContent, Spinner } from '@w3d/ui';
import { record, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import type { VariableRuntime } from '@w3d/variables';
import { createW3DAssetHost } from '../../../api/w3d-assets';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../../api/w3d-data';
import { usePageAssetScope } from '../../../api/assets/provider';
import { createEmbeddedPersistence } from './persistence';
import { useW3DAgentEntry, W3DEditorAgentBridge } from '../../w3d/AgentBridge';
import { useSceneDraftRegistration } from '../plan/points/navigation';
import { usePageVariableContext } from '../data/provider';
import { createPageVariablePreview } from './page-variable-preview';
import { assertSceneIdle, isSceneBusy, useEmbeddedSceneDraftGuard } from './draft-guard';

function InlineBody({ child, component, parent, view, reload, previewVariables }: { child: W3DSession; component: ScreenComponent; parent: ScreenSession; view: ScreenSession; reload: () => void; previewVariables?: VariableRuntime }) {
    const state = useSyncExternalStore(child.subscribe, child.getSnapshot), assets = usePageAssetScope(), base = useRef(component.option.projectData);
    const [conflict, setConflict] = useState(false), [discard, setDiscard] = useState<'reload' | 'exit' | null>(null), [error, setError] = useState('');
    const projectId = String(parent.getSnapshot().document.editCanvasConfig.projectId || ''), host = useMemo(() => createW3DAssetHost(projectId), [projectId]);
    const editor = useRef<W3DEditorHandle>(null), agentEntry = useW3DAgentEntry(child, 'w3d:inline:' + projectId + ':' + component.id, { projectId, pageUid: String(parent.getSnapshot().document.editCanvasConfig.pageUid || '') || undefined });
    const permitClose = useEmbeddedSceneDraftGuard(parent, view, child, component.id, 'inline');
    const busy = state.saving || state.applying || state.agentExecuting;
    const exit = () => { assertSceneIdle(child); return permitClose(() => parent.updateComponent(component.id, target => { target.option.editMode = false; }, { label: '退出三维内联编辑' })); };
    const requestReload = () => { assertSceneIdle(child); reload(); };
    useSceneDraftRegistration('inline:' + component.id, child, async () => {
        if (!editor.current) throw Error('三维编辑器尚未就绪，请稍后再保存');
        await editor.current.save();
    }, exit);
    const options = useMemo(() => ({ assetUrlResolver: assets?.resolver, dracoDecoderPath: import.meta.env.BASE_URL + 'draco/', executeDataAccess: executeW3DDataAccess, fetchDataAccess: fetchW3DDataAccess, sharedVariables: previewVariables }), [assets, previewVariables]);
    useEffect(() => {
        const current = child.getSnapshot();
        if (isSceneBusy(child)) return;
        if (base.current === component.option.projectData || JSON.stringify(component.option.projectData) === JSON.stringify(current.document)) {
            base.current = component.option.projectData;
            setConflict(false);
        } else if (current.dirty) setConflict(true);
        else reload();
    }, [component.option.projectData, state.document, state.dirty, busy, child, reload]);
    const close = () => { try { exit(); } catch (reason) { setError(reason instanceof Error ? reason.message : '退出失败'); } };
    const requestClose = () => {
        if (isSceneBusy(child)) return;
        if (child.getSnapshot().dirty) setDiscard('exit');
        else close();
    };
    const confirmDiscard = () => {
        if (!discard || isSceneBusy(child)) return;
        setDiscard(null);
        if (discard === 'reload') requestReload();
        else close();
    };
    return <div className="embedded-inline-editor" data-runtime-control>
        <W3DEditorAgentBridge session={child} projectId={projectId} editor={editor} ownerKey={agentEntry.ownerKey} parent={parent} componentId={component.id} assetHost={host} />
        {(conflict || error) && <div className="w3dr-error" role="alert">{error || '二维页面中的场景已变化，当前三维修改尚未保存。'}{conflict && <Button size="sm" disabled={busy} onClick={() => setDiscard('reload')}>重新载入页面场景</Button>}</div>}
        {assets ? <W3DEditor ref={editor} onOpenAgent={agentEntry.onOpenAgent} onAgentCommand={agentEntry.onAgentCommand} settingsAgent={agentEntry.settingsAgent} onActivate={agentEntry.onActivate} toolbarMode="embedded2d" session={child} projectId={projectId} assetHost={host} runtimeOptions={options} keyboardMode="local" layout={{ closeConfirmation: 'host', toolbar: component.option.showToolbar !== false, leftPanel: component.option.showLeftPanel !== false, rightPanel: component.option.showRightPanel !== false, title: String(component.option.headerTitle || '三维编辑'), closeLabel: '退出内联编辑' }} host={{ reload: requestReload, close: requestClose }} /> : <Spinner label="准备内联三维编辑器" />}
        <Dialog open={discard !== null} onOpenChange={open => { if (!open) setDiscard(null); }}>
            <DialogContent title="三维场景有未保存修改" description={discard === 'reload' ? '重新载入将丢弃当前独立会话中未保存的修改。' : '退出将丢弃当前独立会话中未保存的修改。'}>
                <div className="dialog-actions"><Button onClick={() => setDiscard(null)}>继续编辑</Button><Button variant="danger" disabled={busy} onClick={confirmDiscard}>放弃未保存修改</Button></div>
            </DialogContent>
        </Dialog>
    </div>;
}
export function InlineSceneEditor({ component, parent, view = parent }: { component: ScreenComponent; parent: ScreenSession; view?: ScreenSession }) {
    const pageVariables = usePageVariableContext().runtime, [child, setChild] = useState<{ session: W3DSession; previewVariables?: VariableRuntime } | null>(null), [version, setVersion] = useState(0), [error, setError] = useState('');
    useEffect(() => {
        setChild(null);
        let session: W3DSession | undefined; const preview = createPageVariablePreview(pageVariables);
        try { session = createW3DSession({ projectData: record(component.option.projectData), revision: parent.getSnapshot().draftRevision, persist: createEmbeddedPersistence(parent, component.id, view), pageVariables }); setChild({ session, previewVariables: preview.runtime }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '打开内联编辑失败'); }
        return () => { session?.dispose(); preview.dispose(); };
    }, [parent, view, component.id, version, pageVariables]);
    const reload = useMemo(() => () => setVersion(value => value + 1), []);
    return error ? <p role="alert" className="form-error">{error}</p> : child ? <InlineBody key={version} child={child.session} component={component} parent={parent} view={view} reload={reload} previewVariables={child.previewVariables} /> : <Spinner label="打开内联三维编辑器" />;
}
