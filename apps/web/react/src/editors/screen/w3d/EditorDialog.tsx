import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { createW3DSession, W3DEditor, type W3DSession, type W3DEditorHandle } from '@w3d/editor-w3d-react';
import { Button, Dialog, DialogContent, Spinner } from '@w3d/ui';
import { findComponentById, record, type ScreenSession } from '@w3d/screen-core';
import type { VariableRuntime } from '@w3d/variables';
import { PageAssetProvider, usePageAssetScope } from '../../../api/assets/provider';
import { createW3DAssetHost } from '../../../api/w3d-assets';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../../api/w3d-data';
import { useEmbeddedScenes } from './scope';
import { createEmbeddedPersistence } from './persistence';
import { useW3DAgentEntry, W3DEditorAgentBridge } from '../../w3d/AgentBridge';
import { useSceneDraftRegistration } from '../plan/points/navigation';
import { usePageVariableContext } from '../data/provider';
import { createPageVariablePreview } from './page-variable-preview';
import { assertSceneIdle, isSceneBusy, useEmbeddedSceneDraftGuard } from './draft-guard';

function EditorBody({ child, parent, close, reload, editor, portal, componentId, previewVariables }: { child: W3DSession; parent: ScreenSession; close: () => void; reload: () => void; editor: RefObject<W3DEditorHandle | null>; portal: HTMLElement | null; componentId: string; previewVariables?: VariableRuntime }) {
    const scope = usePageAssetScope(), projectId = String(parent.getSnapshot().document.editCanvasConfig.projectId || '');
    const host = useMemo(() => createW3DAssetHost(projectId), [projectId]);
    const agentEntry = useW3DAgentEntry(child, 'w3d:dialog:' + projectId, { projectId, pageUid: String(parent.getSnapshot().document.editCanvasConfig.pageUid || '') || undefined });
    const options = useMemo(() => ({ assetUrlResolver: scope?.resolver, dracoDecoderPath: import.meta.env.BASE_URL + 'draco/', executeDataAccess: executeW3DDataAccess, fetchDataAccess: fetchW3DDataAccess, sharedVariables: previewVariables }), [scope, previewVariables]);
    return <div className="embedded-scene-editor"><W3DEditorAgentBridge session={child} projectId={projectId} ownerKey={agentEntry.ownerKey} editor={editor} portalContainer={portal} parent={parent} componentId={componentId} assetHost={host} />{scope ? <W3DEditor keyboardMode="none" onOpenAgent={agentEntry.onOpenAgent} onAgentCommand={agentEntry.onAgentCommand} settingsAgent={agentEntry.settingsAgent} onActivate={agentEntry.onActivate} toolbarMode="embedded2d" ref={editor} session={child} projectId={projectId} assetHost={host} runtimeOptions={options} layout={{ closeLabel: '返回二维编辑器', closeConfirmation: 'host' }} host={{ close, reload }} /> : <Spinner label="准备三维编辑器" />}</div>;
}
function OpenEditor({ child, parent, view, close, reload, componentId, previewVariables }: { child: W3DSession; parent: ScreenSession; view: ScreenSession; close: () => void; reload: () => void; componentId: string; previewVariables?: VariableRuntime }) {
    const [portal, setPortal] = useState<HTMLDivElement | null>(null);
    const state = useSyncExternalStore(child.subscribe, child.getSnapshot), [discard, setDiscard] = useState(false), editor = useRef<W3DEditorHandle>(null);
    useEmbeddedSceneDraftGuard(parent, view, child, componentId, 'dialog');
    const closeWhenIdle = () => { assertSceneIdle(child); close(); };
    const reloadWhenIdle = () => { assertSceneIdle(child); reload(); };
    useSceneDraftRegistration('dialog:' + componentId, child, async () => {
        if (!editor.current) throw Error('三维编辑器尚未就绪，请稍后再保存');
        await editor.current.save();
    }, closeWhenIdle);
    const busy = state.saving || state.applying || state.agentExecuting;
    const requestClose = () => { if (isSceneBusy(child)) return; if (child.getSnapshot().dirty) setDiscard(true); else closeWhenIdle(); };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title="编辑嵌入三维场景" headerProps={{ className: 'mogl-visually-hidden' }} showClose={false} className="embedded-scene-dialog" onKeyDownCapture={event => {
        if (editor.current) { if (editor.current.handleKeyboardShortcut(event)) event.stopPropagation(); return; }
        const key = event.key.toLowerCase();
        if (key !== 'delete' && (!(event.ctrlKey || event.metaKey) || !['s', 'z', 'y'].includes(key))) return;
        event.stopPropagation();
        if (key === 's' || !(event.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) event.preventDefault();
    }}>
        <PageAssetProvider><EditorBody child={child} parent={parent} close={requestClose} reload={reloadWhenIdle} editor={editor} portal={portal} componentId={componentId} previewVariables={previewVariables} /></PageAssetProvider><div className="mogl-portal" ref={setPortal} />
    </DialogContent></Dialog><Dialog open={discard} onOpenChange={setDiscard}><DialogContent title="场景有未保存修改" description="放弃将仅丢弃尚未保存的三维修改。"><div className="w3dr-dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button disabled={busy} variant="danger" onClick={() => { if (!isSceneBusy(child)) closeWhenIdle(); }}>放弃并关闭</Button></div></DialogContent></Dialog></>;
}
export function EmbeddedSceneEditor({ parent, view = parent, id, close }: { parent: ScreenSession; view?: ScreenSession; id: string; close: () => void }) {
    const [version, setVersion] = useState(0);
    const scope = useEmbeddedScenes(), pageVariables = usePageVariableContext().runtime, [child, setChild] = useState<{ session: W3DSession; previewVariables?: VariableRuntime } | null>(null), [error, setError] = useState('');
    useEffect(() => {
        setChild(null);
        let session: W3DSession | undefined; const release = scope?.pause(id), preview = createPageVariablePreview(pageVariables);
        try { session = createW3DSession({ projectData: record(findComponentById(parent.getSnapshot().document, id)?.option.projectData), revision: parent.getSnapshot().draftRevision, persist: createEmbeddedPersistence(parent, id, view), pageVariables }); setChild({ session, previewVariables: preview.runtime }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '打开场景失败'); }
        return () => { session?.dispose(); preview.dispose(); release?.(); };
    }, [parent, view, id, scope, version, pageVariables]);
    return child ? <OpenEditor key={version} child={child.session} parent={parent} view={view} close={close} reload={() => setVersion(value => value + 1)} componentId={id} previewVariables={child.previewVariables} /> : error ? <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="无法编辑场景"><p role="alert">{error}</p></DialogContent></Dialog> : null;
}
