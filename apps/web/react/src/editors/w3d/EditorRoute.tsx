import { preparePreviewTab } from '../../desktop/tabs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useLoaderData, useNavigate, useParams } from 'react-router-dom';
import {
    createW3DSession, extractW3DProjectData, needsSceneLeaveConfirmation, saveCurrentScene,
    SceneLeaveDialog, W3DEditor, type W3DSession, type W3DEditorHandle
} from '@w3d/editor-w3d-react';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { createW3DPersistence, fetchW3DProject, type W3DProjectRecord } from '../../api/w3d';
import type { EditorProjectLoad } from '../../app/editor-loaders';
import { createW3DAssetHost } from '../../api/w3d-assets';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../api/w3d-data';
import { createW3DReleaseHost } from '../../api/w3d-releases';
import '@w3d/editor-w3d-react/style.css';
import { useW3DAgentEntry, W3DEditorAgentBridge } from './AgentBridge';
import { useEditorAgentDock } from '../../features/agent/dock';
import { PageAssetProvider, usePageAssetScope } from '../../api/assets/provider';
import { CliAccessDialog } from '../../features/account/cli/Dialog';

export function W3DEditorRoute() {
    const { projectId = '' } = useParams();
    return <PageAssetProvider><W3DProjectRoute key={projectId} projectId={projectId} /></PageAssetProvider>;
}
function W3DProjectRoute({ projectId }: { projectId: string }) {
    const scope = usePageAssetScope();
    const runtimeOptions = useMemo(() => ({ dracoDecoderPath: import.meta.env.BASE_URL + 'draco/', assetUrlResolver: scope?.resolver, executeDataAccess: executeW3DDataAccess, fetchDataAccess: fetchW3DDataAccess }), [scope]);
    const navigate = useNavigate(), actor = useRef(readToken()).current;
    const routeLoad = useLoaderData<EditorProjectLoad<W3DProjectRecord> | null>();
    const initial = useRef(routeLoad).current;
    const assetHost = useMemo(() => createW3DAssetHost(projectId), [projectId]);
    const [session, setSession] = useState<W3DSession | null>(null);
    const [error, setError] = useState('');
    const [reload, setReload] = useState(0);
    const reloadProject = () => setReload(value => value + 1);
    const [reloadPending, setReloadPending] = useState(false);
    const [cliOpen, setCliOpen] = useState(false);
    const editor = useRef<W3DEditorHandle>(null);
    const currentSession = useRef(session);
    currentSession.current = session;
    useEffect(() => () => { currentSession.current = null; }, []);
    const blocker = useBlocker(({ currentLocation, nextLocation }) =>
        currentLocation.pathname !== nextLocation.pathname && needsSceneLeaveConfirmation(currentSession.current)
    );
    const releaseHost = useMemo(() => createW3DReleaseHost(() => {
        if (needsSceneLeaveConfirmation(currentSession.current)) setReloadPending(true);
        else setReload(value => value + 1);
    }), [projectId]);
    const agentEntry = useW3DAgentEntry(session, 'w3d:' + projectId, { projectId });
    const dock = useEditorAgentDock(agentEntry.ownerKey);
    useEffect(() => {
        const controller = new AbortController();
        let activeSession: W3DSession | null = null;
        setSession(null); setError('');
        if (!actor || readToken() !== actor) { setError('登录身份已变化，请重新打开项目'); return; }
        const project = reload === 0 && initial?.actor === actor ? initial.project : fetchW3DProject(projectId, controller.signal);
        project.then(record => {
            if (controller.signal.aborted) return;
            if (readToken() !== actor) throw Error('登录身份已变化，请重新打开项目');
            if (record.projectType !== '3d') throw Error('请选择三维项目');
            const data = extractW3DProjectData(record.config);
            activeSession = createW3DSession({ projectData: { ...data, name: record.name || data.name },
                revision: record.draftRevision, lastSavedAt: record.updatedAt, persist: createW3DPersistence(record, actor) });
            setSession(activeSession);
        }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '加载三维项目失败'); });
        return () => { controller.abort(); activeSession?.dispose(); };
    }, [projectId, reload, actor, initial]);
    useEffect(() => { if (session) document.title = session.getSnapshot().document.name + ' · 三维编辑器'; }, [session]);
    if (error) return <div className="app-loading"><EmptyState title="三维项目加载失败" description={error} action={<Button onClick={() => setReload(value => value + 1)}>重新加载</Button>} /></div>;
    if (!session || !scope) return <div className="app-loading"><Spinner showLabel label="加载三维项目" /></div>;
    const save = async () => {
        const sceneEditor = editor.current;
        if (!sceneEditor) throw new Error('三维编辑器尚未就绪');
        await sceneEditor.save();
    };
    const preview = async () => {
        const tab = preparePreviewTab(session.getSnapshot().document.name + ' · 预览');
        try {
            if (needsSceneLeaveConfirmation(session)) await saveCurrentScene(session, save);
            if (currentSession.current !== session) { tab.cancel(); return; }
            tab.show(new URL(import.meta.env.BASE_URL + 'glrich/w3d-preview/' + encodeURIComponent(projectId) + '?mode=draft', window.location.href));
        } catch (reason) { tab.cancel(); throw reason; }
    };
    return <div style={{ height: '100dvh', position: 'relative' }}><W3DEditorAgentBridge session={session} projectId={projectId} ownerKey={agentEntry.ownerKey} editor={editor} assetHost={assetHost} /><W3DEditor onOpenCliAccess={() => setCliOpen(true)} onOpenAgent={agentEntry.onOpenAgent} onAgentCommand={agentEntry.onAgentCommand} settingsAgent={agentEntry.settingsAgent} onActivate={agentEntry.onActivate} releaseHost={releaseHost} ref={editor} session={session} projectId={projectId} assetHost={assetHost} host={{ close: () => { void navigate('/glrich/items'); }, preview, reload: reloadProject, supportsReleases: true }} layout={{ closeConfirmation: 'host', rightDock: dock.slot }} runtimeOptions={runtimeOptions} />
        {dock.mount}
        {cliOpen && <CliAccessDialog close={() => setCliOpen(false)} current={{ project: { id: projectId, projectName: session.getSnapshot().document.name, projectType: '3d' } }} />}
        {blocker.state === 'blocked' ? (
            <SceneLeaveDialog key={blocker.location.key} session={session} save={save} proceed={blocker.proceed} cancel={blocker.reset} />
        ) : reloadPending && (
            <SceneLeaveDialog reloading session={session} save={save} proceed={() => { setReloadPending(false); reloadProject(); }} cancel={() => setReloadPending(false)} />
        )}
    </div>;
}
