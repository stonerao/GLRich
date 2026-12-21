import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, LayoutGrid, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Save, Settings2 } from 'lucide-react';
import { findComponentById, PageLockConflictError, readDocument, walkComponents, type ContainerViewport, type ScreenComponent, type ScreenSession, type SharedComponentChange, type SharedComponentUsage } from '@w3d/screen-core';
import { Button, IconButton, SaveStatus, Select, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { fetchPage, fetchProject, saveProjectSource, type ProjectSourceChange, type Project, type ProjectPage } from '../../api/projects';
import { createProjectPage, updateProjectPage } from '../../api/pages';
import { WorkspaceHeaderActions } from '../../app/WorkspaceHeaderActions';
import { createRegisteredComponent } from './registry';
import { ScreenCanvas, type CanvasContextTarget } from './ScreenCanvas';
import { useVChartTheme } from './charts/vchart/useTheme';
import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { ProjectDataPanel } from './data/project/Panel';
import { PageManager } from './PageManager';
import { SelectionContextMenu, type CopySelectionToPage } from './SelectionActions';
import { createCombination } from '../../features/component-combinations/api';
import { definitionFromSelection } from '../../features/component-combinations/model';
import { useCombinationAuthority } from '../../features/component-combinations/permissions';
import { useAction } from '../../features/data/useResource';
import { assertActor } from '../../features/organization/authority';
import { CanvasViewDock, WorkspaceEditActions } from './WorkspaceTools';
import { useScreenCommands } from './useScreenCommands';
import { replacementLocation, type ReplaceSelection } from './library/replace';
import { ScreenMediaLibrary } from '../../features/media/Picker';
import { useAgent, useAgentHost } from '../../features/agent/Provider';
import { useEditorAgentDock } from '../../features/agent/dock';
import { projectMutationUncertain } from '../../features/projects/mutation';
import { screenAgentHost } from '../../features/agent/hosts/screen';
import { PageDataProvider, useCurrentComponentPreviewReader, useDataSourceReader, usePageControlContext } from './data/provider';
import { EmbeddedSceneScope, useEmbeddedScenes } from './w3d/scope';
import { useAgentSceneEditorRequest } from './w3d/agent-open';
import { executeAgentSceneControl } from './w3d/agent-control';
import { PageVariablesPanel } from './variables/Panel';
import { PageNavigationProvider } from './controls/navigation/Context';
import { pageNavigationHref, pageNavigationSearch } from './controls/navigation/model';
import { useOpenScreenPreview } from './preview/draft';
import { useSystemSettings } from '../../features/settings/store';
import { useAuth } from '../../app/auth';
import { useScreenDraftSync } from './sync/screen-draft';
import { usePagePanel } from './pages/panel';
import { useCombinationDetails as useDetailsPanel } from '../../features/component-combinations/panel';
import { usePageManagerUi } from './pages/scope';
import { PageTabs } from './pages/PageTabs';
import { useAutoSave } from './pages/useAutoSave';
import { ShortcutHelp } from './shortcuts/Help';
import { HistoryPanel } from './history/Panel';
import { ZoomControls } from './zoom/Controls';
import { availableProfiles, baseProfileKey } from './profiles/model';
import { createResolutionSession } from './profiles/session';
import { ImportPage } from './import/ImportPage';
import { PageSourceEditor } from './source/Editor';
import { ScreenReleaseAction } from './releases/Create';
import { useEditorLogout, usePageDraftRegistration, useScreenNavigationGuard } from './plan/points/navigation';
import { SceneTimeDraftProvider, useSceneTimeDrafts } from './components/Webgl/Controls/SceneTimeController/drafts';
import { useInspectorInputGuard } from './useInspectorInputGuard';
import { SubrouteProvider } from './subroutes/Context';
import { detachPageSubroutes, findSubrouteViewport } from './subroutes/model';
import { CreateSharedComponentDialog, saveSharedComponent, SharedComponentsPanel, useSharedComponents } from './shared-components/Panel';

const ComponentLibrary = lazy(() => import('./ComponentLibrary').then(module => ({ default: module.ComponentLibrary })));
const ReplaceComponentDialog = lazy(() => import('./library/ReplaceDialog').then(module => ({ default: module.ReplaceComponentDialog })));
const CopyComponentsDialog = lazy(() => import('./pages/CopyComponentsDialog').then(module => ({ default: module.CopyComponentsDialog })));
const SystemSettingsDialog = lazy(() => import('../../features/settings/Dialog').then(module => ({ default: module.SystemSettingsDialog })));
const AgentDataPicker = lazy(() => import('./data/AgentPicker').then(module => ({ default: module.AgentDataPicker })));
const subscribeEmpty = () => () => undefined;
const pageHref = (pageUid: string) => pageNavigationHref(window.location.href, pageUid);

function savedSubrouteRemoval(project: Project, pageUid: string, session: ScreenSession, revision: number) {
    return revision > (project.draftRevision ?? 0) && Boolean(project.pages?.some(child => child.parentPageUid === pageUid)) &&
        !findSubrouteViewport(readDocument(session.serializeSaved()));
}

interface ScreenWorkspaceProps { project: Project; page: ProjectPage; session: ScreenSession; actor: string; sourceEditor?: boolean; lockSessionId?: string; showOverview?: (pageUid: string) => void; canvasStatus?: { pending: boolean; content: ReactNode } }
interface ResolutionWorkspace {
    profileKey: string;
    profiles: ReturnType<typeof availableProfiles>;
    activeProfile?: ReturnType<typeof availableProfiles>[number];
    agentInstanceId: string;
    isAgentInstanceCurrent: (instanceId: string) => boolean;
    editingSession: ScreenSession;
    editingSnapshot: ReturnType<ScreenSession['getSnapshot']>;
    selectProfile: (key: string) => void;
    onContainerViewportsChange: (viewports: ReadonlyMap<string, ContainerViewport>) => void;
}
export function ScreenWorkspace(props: ScreenWorkspaceProps) {
    const snapshot = useSyncExternalStore(props.session.subscribe, props.session.getSnapshot);
    const [projectRecord, setProjectRecord] = useState(props.project), navigate = useNavigate(), location = useLocation();
    const [loadedProject, setLoadedProject] = useState(props.project);
    const [profile, setProfile] = useState({ session: props.session, key: baseProfileKey });
    if (loadedProject !== props.project) {
        setLoadedProject(props.project);
        setProjectRecord(props.project);
    }
    if (profile.session !== props.session) setProfile({ session: props.session, key: baseProfileKey });
    const profileKey = profile.session === props.session ? profile.key : baseProfileKey;
    const setProfileKey = (key: string) => setProfile({ session: props.session, key });
    const containerViewports = useRef<ReadonlyMap<string, ContainerViewport>>(new Map());
    const onContainerViewportsChange = useCallback((viewports: ReadonlyMap<string, ContainerViewport>) => { containerViewports.current = viewports; }, []);
    const profiles = useMemo(() => availableProfiles(snapshot.document), [snapshot.document]), activeProfile = profiles.find(profile => profile.key === profileKey);
    const agentInstanceId = useMemo(() => crypto.randomUUID(), [props.session, activeProfile?.key]);
    const currentAgentInstance = useRef<string>(agentInstanceId); currentAgentInstance.current = agentInstanceId;
    const editingSession = useMemo(() => createResolutionSession(props.session, activeProfile?.key || baseProfileKey, () => {
        if (currentAgentInstance.current !== agentInstanceId) throw Object.assign(new Error('分辨率档案实例已变化，请重新生成计划'), { status: 409 });
    }, () => containerViewports.current), [props.session, activeProfile?.key, agentInstanceId]);
    const editingSnapshot = useSyncExternalStore(editingSession.subscribe, editingSession.getSnapshot);
    const viewportId = findSubrouteViewport(snapshot.document)?.id;
    const draftProject = useMemo(() => {
        if (!projectRecord.pages || viewportId && !savedSubrouteRemoval(projectRecord, props.page.pageUid, props.session, snapshot.draftRevision)) return projectRecord;
        const pages = detachPageSubroutes(projectRecord.pages, props.page.pageUid);
        return pages === projectRecord.pages ? projectRecord : { ...projectRecord, pages };
    }, [viewportId, projectRecord, props.page.pageUid, props.session, snapshot.draftRevision]);
    if (profileKey !== baseProfileKey && !activeProfile) setProfileKey(baseProfileKey);
    const resolution = { profileKey, profiles, activeProfile, agentInstanceId, isAgentInstanceCurrent: (instanceId: string) => currentAgentInstance.current === instanceId, editingSession, editingSnapshot, onContainerViewportsChange, selectProfile: (key: string) => { currentAgentInstance.current = ''; setProfileKey(key); } };
    const changePage = useCallback((pageUid: string, href?: string) => {
        const target = href ? new URL(href, window.location.href) : null;
        if (props.canvasStatus || pageUid !== props.page.pageUid || target && target.href !== window.location.href) {
            void navigate({ pathname: location.pathname, search: target?.search ?? pageNavigationSearch(location.search, pageUid), hash: target?.hash ?? location.hash });
        }
    }, [props.canvasStatus, props.page.pageUid, navigate, location.pathname, location.search, location.hash]);
    return <PageNavigationProvider project={draftProject} pageUid={props.page.pageUid} href={pageHref} onSwitch={changePage}>
        <SubrouteProvider projectId={props.project.id} parent={draftProject.pages?.find(page => page.pageUid === props.page.pageUid) ?? props.page}
            pages={draftProject.pages || []} edit={changePage} viewportId={viewportId}>
        <EmbeddedSceneScope owner={props.session} session={props.session}><PageDataProvider document={editingSnapshot.document} owner={editingSession} session={editingSession} actor={props.actor} eventsEnabled={!activeProfile && !props.canvasStatus}><SceneTimeDraftProvider session={props.session}><WorkspaceContent {...props} resolution={resolution} projectRecord={projectRecord} draftProject={draftProject} setProjectRecord={setProjectRecord} changePage={changePage} /></SceneTimeDraftProvider></PageDataProvider></EmbeddedSceneScope>
        </SubrouteProvider>
    </PageNavigationProvider>;
}
function WorkspaceContent({ project, page, session, actor, sourceEditor, lockSessionId, showOverview, canvasStatus, resolution, projectRecord, draftProject, setProjectRecord, changePage }: ScreenWorkspaceProps & { resolution: ResolutionWorkspace; projectRecord: Project; draftProject: Project; setProjectRecord: React.Dispatch<React.SetStateAction<Project>>; changePage: (pageUid: string, href?: string) => void }) {
    const { user } = useAuth();
    const sceneTimeDrafts = useSceneTimeDrafts();
    const scenes = useEmbeddedScenes();
    const dataIdentityError = usePageControlContext()?.requestError;
    const settings = useSystemSettings(), [settingsOpen, setSettingsOpen] = useState(false);
    const readSource = useDataSourceReader(), readPreview = useCurrentComponentPreviewReader();
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const componentCount = useMemo(() => [...walkComponents(snapshot.document.componentList)].length, [snapshot.document.componentList]);
    const navigate = useNavigate(), location = useLocation();
    const root = useRef<HTMLDivElement>(null);
    const inspectorInputs = useInspectorInputGuard(root);
    const prepareSave = useCallback(() => { inspectorInputs.prepare(); sceneTimeDrafts.prepareSave(); }, [inspectorInputs.prepare, sceneTimeDrafts.prepareSave]);
    const openScreenPreview = useOpenScreenPreview(project.id, page.pageUid, actor, session);
    const [zoom, setZoom] = useState('fit');
    const [actualZoom, setActualZoom] = useState(1), [zoomLocked, setZoomLocked] = useState(false);
    const { profileKey, profiles, activeProfile, agentInstanceId, isAgentInstanceCurrent, editingSession, editingSnapshot, selectProfile, onContainerViewportsChange } = resolution, displayDocument = editingSnapshot.document;
    const [snap, setSnap] = useState(true), [grid, setGrid] = useState(false);
    const [hintContainer, setHintContainer] = useState<HTMLDivElement | null>(null);
    const [actionError, setActionError] = useState(''), [actionNotice, setActionNotice] = useState('');
    const currentPage = projectRecord.pages?.find(item => item.pageUid === page.pageUid) || page;
    const { items: sharedComponents, updateItem: updateSharedComponent } = useSharedComponents(
        project, snapshot.draftRevision, currentPage, snapshot.document.componentList, setActionError);
    const [shareRequest, setShareRequest] = useState<{ owner: ScreenSession; ids: string[]; name: string } | null>(null);
    const [dataPicker, setDataPicker] = useState<'all' | 'access' | 'model' | null>(null);
    const createdPageToOpen = useRef<{ runId: string; pageUid: string } | null>(null);
    const combinations = useCombinationAuthority();
    const combinationSave = useAction();
    const agent = useAgent();
    const selectedData = useSyncExternalStore(agent?.client?.subscribe || subscribeEmpty, () => agent?.client?.getSnapshot().selectedData);
    const sceneEditor = useAgentSceneEditorRequest({ client: agent?.client, session, scenes, actor, instanceId: agentInstanceId, isCurrent: isAgentInstanceCurrent, onError: setActionError });
    useVChartTheme(session, setActionError);
    const [pageOperationBusy, setPageOperationBusy] = useState(false), switching = Boolean(canvasStatus);
    const pageBusy = pageOperationBusy || switching;
    useEffect(() => { setActionError(''); setActionNotice(''); }, [session]);
    const { openedPages, openPage, closePage, requestCreate, autoSaveEnabled, setAutoSaveEnabled, lastSavedAt, setLastSavedAt } = usePageManagerUi();
    const autoSaveBlocked = useRef({ pageBusy: false, pending: false, hasPendingDraft: sceneTimeDrafts.hasPending });
    const onPageBusy = useCallback((busy: boolean) => { autoSaveBlocked.current.pageBusy = busy; setPageOperationBusy(busy); }, []);
    const navigationGuard = useScreenNavigationGuard();
    const saveSceneDrafts = navigationGuard?.saveSceneDrafts;
    const prepareSceneSave = useCallback(async () => { prepareSave(); await saveSceneDrafts?.(); }, [prepareSave, saveSceneDrafts]);
    usePageDraftRegistration(session, () => autoSaveBlocked.current.pageBusy);
    const requestLogout = useEditorLogout(actor, setActionError);
    const subrouteMetadataPending = () => savedSubrouteRemoval(projectRecord, page.pageUid, session, session.getSnapshot().draftRevision);
    const sync = useScreenDraftSync({
        project: projectRecord, pageUid: page.pageUid, session, actor, accountId: user?.id || '',
        canRefresh: () => !switching && !navigationGuard?.blocked && !autoSaveBlocked.current.pageBusy &&
            ![...(navigationGuard?.drafts.values() || [])].some(({ current }) => current.dirty()),
        refreshed: setProjectRecord,
        editor: { sessionId: lockSessionId,
            busy: () => switching || !!navigationGuard?.blocked || autoSaveBlocked.current.pageBusy || sceneTimeDrafts.hasPending() ||
                inspectorInputs.hasPending() || [...(navigationGuard?.drafts.values() || [])].some(({ current }) => current.kind !== 'page' && current.dirty()),
            saved: draftRevision => {
                if (!subrouteMetadataPending()) setProjectRecord(value => ({ ...value, draftRevision }));
            },
            refreshProjectAfterSave: subrouteMetadataPending,
        },
    });
    autoSaveBlocked.current.pending = Boolean(switching || navigationGuard?.blocked || sync?.pendingRevision);
    autoSaveBlocked.current.hasPendingDraft = () => sceneTimeDrafts.hasPending() || inspectorInputs.hasPending();
    useAutoSave(session, autoSaveEnabled, actor, autoSaveBlocked, setLastSavedAt);
    const panel = usePagePanel(setActionError), details = useDetailsPanel(setActionError);
    const [context, setContext] = useState<CanvasContextTarget | null>(null);
    const commands = useScreenCommands(editingSession, setActionError, pageBusy, prepareSceneSave, inspectorInputs.prepare, root);
    const located = useRef('');
    useEffect(() => {
        const target = location.state?.projectDataSelection;
        if (target?.pageUid === page.pageUid && located.current !== location.key && findComponentById(session.getSnapshot().document, target.componentId)) {
            located.current = location.key;
            session.select([target.componentId]);
        }
    }, [location.key, location.state, session, page.pageUid]);
    async function saveSource(change: ProjectSourceChange, revision: number) {
        if (autoSaveBlocked.current.pageBusy || switching) throw Error('正在切换或保存页面');
        if (revision !== session.getSnapshot().draftRevision) throw Error('项目草稿已变化，请重新打开接口配置');
        onPageBusy(true);
        try {
            await prepareSceneSave();
            const operation = session.lockForPageOperation();
            let result;
            try {
                await operation.waitForSave();
                await operation.save();
                assertActor(actor, true);
                result = await saveProjectSource(project.id, session.getSnapshot().draftRevision, page.pageUid, lockSessionId, change);
            } finally { operation.release(); }
            const changed = new Map(result.pages.map(item => [item.pageUid, item.contentJson]));
            const current = changed.get(page.pageUid);
            if (current !== undefined) session.refreshSaved(current, result.draftRevision);
            else session.adoptRevision(result.draftRevision);
            const saved = session.serializeSaved();
            setProjectRecord(previous => ({ ...previous, draftRevision: result.draftRevision, projectDataSources: result.projectDataSources,
                hasUnpublishedChanges: true, pages: previous.pages?.map(item => ({ ...item,
                    contentJson: item.pageUid === page.pageUid ? saved : changed.get(item.pageUid) ?? item.contentJson })) }));
            setLastSavedAt(new Date().toISOString());
        } finally { onPageBusy(false); }
    }
    async function applyShared(change: SharedComponentChange, onError: (message: string) => void = setActionError) {
        if (autoSaveBlocked.current.pageBusy || switching || activeProfile || snapshot.committing || snapshot.agentExecuting) return false;
        setActionError('');
        onPageBusy(true);
        try {
            const removingFromOtherPage = change.action === 'removeFromPage' && change.pageUid !== page.pageUid;
            if (!removingFromOtherPage) await prepareSceneSave();
            const operation = session.lockForPageOperation();
            let result;
            let refreshed: ProjectPage | undefined;
            const affectsCurrentPage = !removingFromOtherPage && (change.action !== 'addToPages' || change.pageUids.includes(page.pageUid));
            try {
                await operation.waitForSave();
                if (!removingFromOtherPage) await operation.save();
                result = await saveSharedComponent(project.id, session.getSnapshot().draftRevision, lockSessionId, change);
                if (affectsCurrentPage) refreshed = await fetchPage(project.id, page.pageUid);
            } finally { operation.release(); }
            if (refreshed?.draftRevision !== undefined) session.refreshSaved(refreshed.contentJson || '{}', refreshed.draftRevision);
            else if (!affectsCurrentPage) session.adoptRevision(result.draftRevision);
            updateSharedComponent(result.item);
            const replaceId = change.action === 'place' ? change.placements.find(place => place.pageUid === page.pageUid)?.replaceId : undefined;
            const selectedId = replaceId ?? result.item.usage.filter(use => use.pageUid === page.pageUid).at(-1)?.instanceId;
            if (affectsCurrentPage && selectedId) session.select([selectedId]);
            setProjectRecord(previous => ({ ...previous, draftRevision: refreshed?.draftRevision ?? result.draftRevision }));
            if (!removingFromOtherPage) setLastSavedAt(new Date().toISOString());
            setShareRequest(null);
            setActionNotice(change.action === 'removeFromPage' ? '已移除公共组件引用' : replaceId ? '已替换为公共组件引用' : change.action === 'create' ? '已加入公共组件' : '已添加公共组件引用');
            return true;
        } catch (reason) { onError(reason instanceof Error ? reason.message : '公共组件操作失败'); return false; }
        finally { onPageBusy(false); }
    }
    function insertShared(id: string, position?: { x: number; y: number }) {
        void applyShared({ action: 'place', componentId: id, placements: [{ pageUid: page.pageUid, ...position }] });
    }
    async function removeSharedUsage(componentId: string, use: SharedComponentUsage, onError?: (message: string) => void) {
        if (use.pageUid !== page.pageUid) {
            return applyShared({ action: 'removeFromPage', componentId, pageUid: use.pageUid, instanceId: use.instanceId }, onError);
        }
        let removed = false;
        commands.run(() => {
            const instance = findComponentById(editingSession.getSnapshot().document, use.instanceId);
            if (instance?.sharedComponent?.id !== componentId) throw Error('公共组件引用已变化');
            editingSession.removeComponents([instance.id], { label: '移除公共组件引用' });
            setActionNotice('');
            removed = true;
        });
        return removed;
    }
    const createShared = activeProfile ? undefined : () => commands.run(() => {
        const { selection, document } = session.getSnapshot();
        const title = selection.length === 1 ? findComponentById(document, selection[0])?.chartConfig?.title : undefined;
        setShareRequest({ owner: session, ids: [...selection], name: title || '公共组件' });
    });
    const editShared = activeProfile ? undefined : (id: string) => commands.run(() => {
        session.select([id]);
        const link = findComponentById(session.getSnapshot().document, id)?.sharedComponent;
        const item = sharedComponents.find(component => component.id === link?.id);
        setActionNotice(item ? `正在编辑「${item.name}」，保存后会同步 ${new Set(item.usage.map(use => use.pageUid)).size} 个引用页面。` : '编辑后保存即可同步引用页面。');
    });
    const [copyRequest, setCopyRequest] = useState<{ owner: ScreenSession; ids: readonly string[]; restoreFocus?: () => void } | null>(null);
    const copyToPage: CopySelectionToPage = (ids, restoreFocus) => commands.run(() => {
        setActionNotice('');
        setCopyRequest({ owner: editingSession, ids, restoreFocus });
    });
    const [replaceRequest, setReplaceRequest] = useState<{ owner: ScreenSession; original: ScreenComponent; allowShared: boolean; restoreFocus: () => void } | null>(null);
    const openReplace: ReplaceSelection = (component, restoreFocus) => {
        setActionError('');
        setActionNotice('');
        const location = replacementLocation(editingSession.getSnapshot().document, component);
        setReplaceRequest({ owner: editingSession, original: component, allowShared: !activeProfile && !location.ancestors.some(node => node.sharedComponent), restoreFocus });
    };
    const saveCombination = combinations.manage ? () => commands.run(() => {
        const definition = definitionFromSelection(editingSession.copy().components);
        if (!definition) return;
        setActionNotice('');
        void combinationSave.run(async () => {
            assertActor(actor, combinations.manage);
            const value = await createCombination({ name: '组' + crypto.randomUUID().slice(0, 8), definition });
            assertActor(actor, combinations.manage);
            return value;
        }, value => setActionNotice('「' + value.name + '」已保存为组件组合草稿。'));
    }) : undefined;
    const editActionsDisabled = pageBusy || snapshot.agentExecuting || snapshot.committing;
    const projectName = projectRecord.projectName || '未命名项目';
    const parentPage = projectRecord.pages?.find(item => item.pageUid === currentPage.parentPageUid);
    useEffect(() => { openPage(page.pageUid); }, [openPage, page.pageUid]);
    useEffect(() => {
        if (projectRecord.pages) for (const id of openedPages) if (id !== page.pageUid && !projectRecord.pages.some(item => item.pageUid === id)) closePage(id);
    }, [openedPages, projectRecord.pages, page.pageUid, closePage]);
    const tabIds = openedPages.includes(page.pageUid) ? openedPages : [...openedPages, page.pageUid];
    const pageTabs = tabIds.map(id => id === page.pageUid ? currentPage : projectRecord.pages?.find(item => item.pageUid === id)).filter((item): item is ProjectPage => Boolean(item));
    useEffect(() => { document.title = projectName + ' / ' + currentPage.pageName; }, [projectName, currentPage.pageName]);
    const save = async () => { try { await prepareSceneSave(); await session.save(); setActionError(''); } catch (reason) { setActionError(reason instanceof Error ? reason.message : '保存失败'); } };
    const visit = (path: string, closedPage?: string) => {
        if (closedPage) navigationGuard?.afterNavigation(path, () => closePage(closedPage));
        void navigate(path);
    };
    const pagePath = useCallback((pageUid: string) => location.pathname + pageNavigationSearch(location.search, pageUid) + location.hash,
        [location.pathname, location.search, location.hash]);
    const closePageTab = (pageUid: string) => {
        if (pageUid !== page.pageUid) { closePage(pageUid); return; }
        const index = pageTabs.findIndex(item => item.pageUid === pageUid), next = pageTabs[index + 1] || pageTabs[index - 1];
        visit(next ? pagePath(next.pageUid) : '/glrich/items', pageUid);
    };
    const add = () => commands.run(() => {
        const component = createRegisteredComponent('BarCommon', crypto.randomUUID());
        editingSession.addComponent(component); editingSession.select([component.id]);
    });
    const preview = useCallback(async (pageUid = page.pageUid) => {
        setActionError('');
        try { await openScreenPreview(pageUid, prepareSceneSave, projectRecord.pages?.find(item => item.pageUid === pageUid)?.parentPageUid || undefined); }
        catch (reason) { setActionError(reason instanceof Error ? reason.message : '打开预览失败'); }
    }, [page.pageUid, openScreenPreview, prepareSceneSave, projectRecord.pages]);
    const openLayers = useCallback(() => panel.openTab('layers'), [panel.openTab]);
    const afterDelete = useCallback((pageUid?: string) => {
        navigationGuard?.markPageDeleted();
        void navigate(pageUid ? pagePath(pageUid) : '/glrich/items');
    }, [navigationGuard, navigate, pagePath]);
    const agentHost = screenAgentHost({ project: projectRecord, page: currentPage, session, editingSession, profileKey: activeProfile?.key || baseProfileKey, isCurrent: () => isAgentInstanceCurrent(agentInstanceId),
        route: location.pathname + location.search, panel: panel.tab, instanceId: agentInstanceId, busy: pageBusy, readSource, readPreview,
        openTab: tab => { panel.openTab(tab); root.current?.querySelector<HTMLElement>('.screen-tree')?.focus({ preventScroll: true }); }, openSceneEditor: sceneEditor.open,
        controlScene: (componentId, command, signal) => executeAgentSceneControl({ session, scenes, actor, isCurrent: () => isAgentInstanceCurrent(agentInstanceId) }, componentId, command, signal),
        prepareInspectorInput: inspectorInputs.prepare, prepareWrite: prepareSave, assertSceneClean: navigationGuard?.assertSceneClean,
        selectedData, openDataPicker: setDataPicker,
        renamePage: async (pageUid, pageName, expectedRevision, signal) => {
            assertActor(actor, true);
            const { draftRevision } = await updateProjectPage({ projectId: project.id, pageUid, pageName, expectedRevision }, signal);
            assertActor(actor, true);
            session.adoptRevision(draftRevision);
            setProjectRecord(current => ({ ...current, draftRevision, hasUnpublishedChanges: true,
                pages: current.pages?.map(item => item.pageUid === pageUid ? { ...item, pageName } : item) }));
            return { pageUid, pageName, draftRevision };
        },
        createBlankPage: async (name, open, runId, expectedRevision, signal) => {
            let receipt: Awaited<ReturnType<typeof createProjectPage>>;
            try {
                assertActor(actor, true);
                receipt = await createProjectPage({ projectId: project.id, pageName: name, pageRole: 'display', expectedRevision,
                    width: projectRecord.defaultWidth ?? 1920, height: projectRecord.defaultHeight ?? 1080, inheritProjectResponsive: true }, signal);
            } catch (reason) {
                if (projectMutationUncertain(reason)) throw new Error('空白页创建结果待核对，请刷新工程并检查页面列表。');
                throw reason;
            }
            session.adoptRevision(receipt.draftRevision);
            try {
                const refreshed = await fetchProject(project.id, signal);
                assertActor(actor, true);
                setProjectRecord(refreshed);
            } catch {
                setActionNotice('已创建空白页「' + name + '」，请刷新工程查看页面列表。');
                return { created: true, name, ...receipt, listRefreshed: false };
            }
            setActionNotice('已创建空白页「' + name + '」。');
            if (open) createdPageToOpen.current = { runId, pageUid: receipt.pageUid };
            return { created: true, name, ...receipt };
        },
        finishRun: runId => {
            const created = createdPageToOpen.current;
            if (created?.runId !== runId) return;
            createdPageToOpen.current = null;
            try { navigationGuard?.assertClean(); changePage(created.pageUid); }
            catch { setActionNotice('空白页已创建。请先处理当前页的修改，再打开新页面。'); }
        },
        switchPage: async pageUid => { navigationGuard?.assertClean(); await navigate(pagePath(pageUid)); } });
    useAgentHost({ ...agentHost, caption: projectName + ' / ' + currentPage.pageName });
    const dock = useEditorAgentDock(agentHost.key);
    const docked = Boolean(dock.slot?.width);
    useEffect(() => {
        if (docked && details.collapsed) details.toggle();
    }, [docked, details.collapsed, details.toggle]);
    const agentClient = agent?.client;
    const referenceComponent = agent && agentClient ? (id: string) => {
        try {
            const component = findComponentById(editingSession.getSnapshot().document, id);
            if (!component || !isAgentInstanceCurrent(agentInstanceId)) throw new Error('组件或所属档案已变化，请重新选择');
            agent.open(agentHost.key);
            agentClient.referenceComponent({ id, name: String(component.chartConfig?.title || component.key || id), editorInstanceId: agentInstanceId, hostKey: agentHost.key });
            return true;
        } catch (reason) {
            setActionError(reason instanceof Error ? reason.message : '无法添加组件引用');
            return false;
        }
    } : undefined;
    const canvasTools = useMemo(() => <CanvasViewDock autoHide={settings.chartToolsStatusHide} snap={snap} grid={grid} onSnapToggle={() => setSnap(value => !value)} onGridToggle={() => setGrid(value => !value)}>
        <ZoomControls value={zoom} scale={actualZoom} locked={zoomLocked} onChange={setZoom} onLockChange={locked => { if (locked) setZoom(String(actualZoom)); setZoomLocked(locked); }} />
    </CanvasViewDock>, [settings.chartToolsStatusHide, snap, grid, zoom, actualZoom, zoomLocked]);
    return <div className="screen-workspace" ref={root} data-mogl-density="compact"
        style={{ '--mogl-tree-width': (panel.collapsed ? 0 : panel.width) + 'px', '--mogl-inspector-width': (dock.slot?.width || (details.collapsed ? 0 : details.width)) + 'px' } as CSSProperties} data-resizing-panel={panel.resizing || details.resizing || undefined}>
        <header className="screen-header"><IconButton label="返回项目" variant="ghost" disabled={pageBusy} onClick={() => visit('/glrich/items')}><ArrowLeft size={17} /></IconButton>
            <IconButton label={docked ? '切换至属性面板' : details.collapsed ? '展开属性面板' : '收起属性面板'} aria-controls="screen-details" aria-expanded={!docked && !details.collapsed} variant="ghost" onClick={docked ? dock.slot?.close : details.toggle}>{docked || details.collapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}</IconButton>
            <div className="screen-header-identity"><span className="screen-project-name" title={projectName}>{projectName}</span>
                {parentPage && <Button size="sm" variant="ghost" disabled={pageBusy} onClick={() => changePage(parentPage.pageUid)}>/ {parentPage.pageName}</Button>}
                <span className="muted" title={currentPage.pageName}>/ {currentPage.pageName}</span></div>
            {showOverview && <Button size="sm" variant="secondary" onClick={() => showOverview(page.pageUid)} disabled={pageBusy || snapshot.committing || snapshot.agentExecuting}><LayoutGrid size={14} />画布总览</Button>}
            <SaveStatus state={snapshot.saveState} error={snapshot.error?.message} lastSavedAt={lastSavedAt} conflictLabel={snapshot.error instanceof PageLockConflictError ? '编辑锁冲突' : undefined} />
            <IconButton label={panel.collapsed ? '展开页面侧栏' : '收起页面侧栏'} aria-controls="screen-page-panel" aria-expanded={!panel.collapsed} variant="ghost" onClick={panel.toggle}>{panel.collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</IconButton>
            <WorkspaceEditActions session={session} snapshot={snapshot} commands={commands} disabled={editActionsDisabled} onAdd={add} />
            <div className="screen-header-actions"><label className="screen-auto-save-toggle"><span>自动保存</span><Switch aria-label="自动保存" checked={autoSaveEnabled} onCheckedChange={setAutoSaveEnabled} /></label><IconButton label="系统设置" variant="ghost" onClick={() => setSettingsOpen(true)}><Settings2 size={16} /></IconButton><Button disabled={pageBusy || snapshot.saveState === 'saving' || snapshot.agentExecuting} onClick={() => { void preview(); }}><Eye size={15} />预览</Button>
                <ImportPage session={session} disabled={pageBusy || snapshot.saveState === 'saving' || snapshot.agentExecuting || snapshot.committing} prepareInput={() => { if (profileKey !== baseProfileKey) navigationGuard?.assertSceneClean(); prepareSave(); }} onError={setActionError} onImported={message => { if (profileKey !== baseProfileKey) selectProfile(baseProfileKey); setActionError(''); setActionNotice(message); }} />
                <PageSourceEditor key={page.pageUid + (sourceEditor ? ':source' : ':canvas')} session={session} actor={actor} initialOpen={sourceEditor} disabled={pageBusy || snapshot.saveState === 'saving' || snapshot.agentExecuting || snapshot.committing}
                    prepareInput={() => { navigationGuard?.assertSceneClean(); prepareSave(); }} onError={setActionError} onApplied={message => { if (profileKey !== baseProfileKey) selectProfile(baseProfileKey); setActionError(''); setActionNotice(message); }} />
                {['OWNER', 'EDIT'].includes(projectRecord.currentUserPermission || '') && <ScreenReleaseAction key={JSON.stringify([project.id, page.pageUid, actor])}
                    projectId={project.id} actor={actor} session={session} prepareSave={prepareSceneSave} disabled={pageBusy || snapshot.saveState === 'saving' || snapshot.agentExecuting || snapshot.committing} />}
                <Button variant="primary" disabled={pageBusy || snapshot.saveState === 'saving' || snapshot.agentExecuting} onClick={() => { void save(); }}><Save size={14} />保存</Button><WorkspaceHeaderActions requestLogout={requestLogout} cliTarget={{ project: projectRecord, page: currentPage }} /></div>
            {sync?.pendingRevision && <div className="screen-sync-status" role="status">服务器已有草稿版本 {sync.pendingRevision}，本地内容已保留。</div>}
            {sync?.releaseChanged && <div className="screen-sync-status" role="status" data-release-id={sync.releaseId || undefined}>线上发布版本已更新。</div>}
        </header>
        <div ref={dock.slot?.workspaceRef} className="screen-editor-body"><aside id="screen-page-panel" className="screen-tree" data-collapsed={panel.collapsed || undefined} tabIndex={-1} aria-label="页面与图层">
            <Tabs value={panel.tab} onValueChange={panel.selectTab} className="screen-side-tabs"><TabsList><TabsTrigger value="pages">页面</TabsTrigger><TabsTrigger value="layers">图层</TabsTrigger><TabsTrigger value="components">组件</TabsTrigger><TabsTrigger value="variables">变量</TabsTrigger><TabsTrigger value="data">数据</TabsTrigger><TabsTrigger value="resources">资源</TabsTrigger></TabsList>
                <TabsContent value="pages" forceMount><PageManager project={projectRecord} displayedPages={draftProject.pages} pageUid={page.pageUid} session={session} lockSessionId={lockSessionId} onChanged={setProjectRecord} onSwitch={changePage} onSubrouteCreated={openLayers} prepareSave={prepareSceneSave} switching={switching}
                    onDeleted={afterDelete} onError={setActionError} onBusyChange={onPageBusy} onPreview={preview} />
                    <SharedComponentsPanel key={JSON.stringify([project.id, page.pageUid])} items={sharedComponents} project={draftProject} currentPageUid={page.pageUid} disabled={editActionsDisabled || Boolean(activeProfile)}
                        add={(componentId, pageUids, onError) => applyShared({ action: 'addToPages', componentId, pageUid: page.pageUid, pageUids }, onError)}
                        remove={removeSharedUsage}
                        openUsage={use => { if (use.pageUid === page.pageUid) session.select([use.instanceId]); else changePage(use.pageUid); }} />
                </TabsContent>
                <TabsContent value="layers"><LayersPanel session={editingSession} snapshot={editingSnapshot} run={commands.run} commands={commands} copyToPage={copyToPage} onReplace={openReplace} createShared={createShared} editShared={editShared} disabled={editActionsDisabled} /></TabsContent>
                <TabsContent value="components"><Suspense fallback={<span role="status">正在加载组件库…</span>}><ComponentLibrary session={editingSession} run={commands.run} disabled={pageBusy} /></Suspense></TabsContent>
                <TabsContent value="variables"><PageVariablesPanel session={session} disabled={pageBusy} /></TabsContent>
                <TabsContent value="data">{panel.tab === 'data' && <ProjectDataPanel key={page.pageUid} project={draftProject} pageUid={page.pageUid} document={snapshot.document}
                    revision={snapshot.draftRevision} disabled={editActionsDisabled} save={saveSource} locate={usage => {
                        if (usage.pageUid === page.pageUid) session.select([usage.componentId]);
                        else void navigate(pagePath(usage.pageUid), { state: { projectDataSelection: { pageUid: usage.pageUid, componentId: usage.componentId } } });
                    }} />}</TabsContent>
                <TabsContent value="resources"><ScreenMediaLibrary projectId={project.id} /></TabsContent>
            </Tabs>{!panel.collapsed && <div className="screen-panel-resize" role="separator" aria-label="调整页面侧栏宽度" aria-orientation="vertical" aria-valuemin={200} aria-valuemax={500} aria-valuenow={panel.width} tabIndex={0} {...panel.resizeProps} />}
        </aside><div className="screen-profile-canvas"><div className="screen-page-canvas" aria-busy={canvasStatus?.pending || undefined}>
            <ScreenCanvas key={page.pageUid} document={displayDocument} session={editingSession} sceneOwner={session} eventsEnabled={!activeProfile && !switching} selection={snapshot.selection} snap={snap} grid={grid} alignRange={settings.chartAlignRange} disabled={pageBusy} hintContainer={hintContainer}
            zoom={zoom === 'fit' ? undefined : Number(zoom)} zoomLocked={zoomLocked} onScaleChange={setActualZoom} onContainerViewportsChange={onContainerViewportsChange} onZoomChange={value => setZoom(value.toFixed(3))} onError={setActionError} onContextMenu={setContext} onDropSharedComponent={activeProfile ? undefined : insertShared} />
            {canvasStatus && <div className="screen-page-canvas-status">{canvasStatus.content}</div>}
            </div>
            <div className="screen-canvas-notice-anchor"><div className="screen-canvas-notices" ref={setHintContainer} /></div>
            <PageTabs pages={pageTabs} current={page.pageUid} dirty={snapshot.dirty} disabled={pageBusy || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving'} autoSaveEnabled={autoSaveEnabled} saveState={snapshot.saveState} lastSavedAt={lastSavedAt} onSwitch={changePage} onClose={closePageTab} onCreate={() => { panel.openTab('pages'); requestCreate(); }}
                canvasTools={canvasTools} />
            {activeProfile && <p className="screen-profile-edit-note">{activeProfile.name} · 布局和显隐写入当前档案，组件结构、锁定与配置跨档案共享。</p>}
        </div>
            <div id="screen-details" className="screen-inspector-shell" hidden={details.collapsed || docked}>
                <div className="screen-inspector-resize" role="separator" aria-label="调整属性面板宽度" aria-orientation="vertical" aria-valuemin={300} aria-valuemax={600} aria-valuenow={details.width} tabIndex={0} {...details.resizeProps} />
                {dock.slot?.header}
                <Inspector key={JSON.stringify([project.id, page.pageUid, inspectorInputs.epoch])} session={session} editingSession={editingSession} snapshot={snapshot} onError={setActionError} profile={activeProfile} sizeLocked={zoomLocked} disabled={pageBusy} pageRole={projectRecord.pages?.find(item => item.pageUid === page.pageUid)?.pageRole || page.pageRole} sceneEditorRequest={sceneEditor.request} prepareInput={inspectorInputs.prepare} />
            </div></div>
        {dock.mount}
        <footer className="screen-status"><HistoryPanel session={session} run={commands.run} /><span>{displayDocument.editCanvasConfig.width} × {displayDocument.editCanvasConfig.height}</span>
            <span>{componentCount} 个对象</span><span>已选 {snapshot.selection.length}</span><span>版本 r{snapshot.draftRevision}</span>
            {(dataIdentityError || actionError || snapshot.error) && <span role="alert" className="form-error">{dataIdentityError || actionError || snapshot.error?.message}</span>}
            {combinationSave.error && <span role="alert" className="form-error">{combinationSave.error}</span>}
            {combinationSave.busy && <span role="status">正在保存组合…</span>}
            {actionNotice && <span role="status">{actionNotice}</span>}
            <div className="screen-status-tools"><ShortcutHelp />
                <Select label="编辑分辨率档案" className="screen-profile-select" value={activeProfile?.key || baseProfileKey} options={[{ value: baseProfileKey, label: `母版 ${snapshot.document.editCanvasConfig.width} × ${snapshot.document.editCanvasConfig.height}` }, ...profiles.map(profile => ({ value: profile.key, label: `${profile.name} · ${profile.width} × ${profile.height}` }))]}
                    onValueChange={value => commands.run(() => { if (value !== profileKey) { navigationGuard?.assertSceneClean(); selectProfile(value); } if (!zoomLocked) setZoom('fit'); })} />
                {activeProfile && <span className="screen-profile-badge">当前档案编辑</span>}
            </div>
        </footer>
        <SelectionContextMenu context={context} label="画布快捷菜单" onContextChange={setContext}
            restoreFocus={() => root.current?.querySelector<HTMLElement>('.screen-canvas-host')?.focus({ preventScroll: true })}
            onReferenceComponent={referenceComponent}
            session={editingSession} snapshot={editingSnapshot} commands={commands} saveCombination={saveCombination} createShared={createShared} editShared={editShared} copyToPage={copyToPage} onReplace={openReplace} disabled={editActionsDisabled} />
        {shareRequest?.owner === session && <CreateSharedComponentDialog initialName={shareRequest.name} busy={pageBusy} close={() => setShareRequest(null)}
            save={name => { void applyShared({ action: 'create', pageUid: page.pageUid, name, componentIds: shareRequest.ids }); }} />}
        <Suspense fallback={<span role="status">正在加载…</span>}>
        {replaceRequest?.owner === editingSession && <ReplaceComponentDialog original={replaceRequest.original} session={editingSession}
            sharedItems={replaceRequest.allowShared ? sharedComponents : []}
            replaceShared={(componentId, onError) => applyShared({ action: 'place', componentId, placements: [{ pageUid: page.pageUid, replaceId: replaceRequest.original.id }] }, onError)}
            restoreFocus={replaceRequest.restoreFocus} disabled={editActionsDisabled} prepare={inspectorInputs.prepare} close={() => setReplaceRequest(null)} />}
        {copyRequest?.owner === editingSession && <CopyComponentsDialog project={projectRecord} pageUid={page.pageUid} session={session} editingSession={editingSession}
            ids={copyRequest.ids} restoreFocus={copyRequest.restoreFocus} disabled={editActionsDisabled} close={() => setCopyRequest(null)} onBusy={onPageBusy}
            onCopied={updated => {
                setProjectRecord(value => ({ ...value, draftRevision: updated.draftRevision, hasUnpublishedChanges: true,
                    pages: value.pages?.map(item => item.pageUid === updated.pageUid ? updated : item) }));
                setActionNotice('已复制到「' + updated.pageName + '」');
            }} />}
        {settingsOpen && <SystemSettingsDialog close={() => setSettingsOpen(false)} />}
        {dataPicker && <AgentDataPicker source={dataPicker} current={selectedData} close={() => setDataPicker(null)} choose={data => {
            try {
                assertActor(actor, true);
                agent?.client?.selectData(data); setDataPicker(null); setActionNotice('Agent 对话已选择数据「' + data.name + '」。');
            } catch (reason) { setActionError(reason instanceof Error ? reason.message : '数据选择已失效'); setDataPicker(null); }
        }} />}
        </Suspense>
    </div>;
}
