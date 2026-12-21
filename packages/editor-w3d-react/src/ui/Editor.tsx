import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { needsSceneLeaveConfirmation } from './project/Leave.js';
import { ArrowLeft, Box, BookOpen, Eye, Focus, Plus, Redo2, Save, Settings, Trash2, Undo2 } from 'lucide-react';
import { Badge, Button, ConfirmDialog, Dialog, DialogContent, EmptyState, FeedbackScope, IconButton, Modal, SaveStatus, useToast } from '@w3d/ui';
import type { AssetHost, ProjectHost, AssetScope } from '@w3d/contracts';
import { asRecord, mergeConfig, normalizeW3DProject, parseProjectJSON, readPath, type W3DCommand, type W3DProject, type W3DSession } from '../core/index.js';
import { createDocumentComponent, getComponentCapability } from '../core/catalog.js';
import { HistoryTrendManager } from './trend/Panel.js';
import { checkpointTrends, snapshotTrends } from './trend/persist.js';
import { ComponentInspector, SceneInspector, type PropertyFocus } from './Inspector.js';
import { ComponentEvents } from './events/Editor.js';
import { Viewport, type ViewportHandle } from './Viewport.js';
import type { W3DRuntime, W3DRuntimeOptions } from '../runtime/scene.js';
import { ResourcePicker, type AssetPickerRequest } from './ResourcePicker.js';
import { PointManager } from './scene/points/Manager.js';
import { CameraViewManager } from './scene/camera/Manager.js';
import { SceneTree } from './structure/SceneTree.js';
import { VariableManager } from './variables/Manager.js';
import { ComponentLibrary } from './library/Components.js';
import { AssetLibrary } from './assets/Library.js';
import { assetCommand } from './assets/use.js';
import { componentAssetPatch, componentAssetRequest, type ComponentAssetPickerParams } from './properties/assets.js';
import { componentEditorSection, type ComponentEditorSectionParams } from './properties/sections.js';
import { AreaManager } from './areas/Manager.js';
import { LabelManager } from './labels/Manager.js';
import { LabelLayout } from './labels/Layout.js';
import { PathManager } from './paths/Manager.js';
import { HeatmapManager, type HeatmapTab } from './heatmap/Manager.js';
import { TourManager } from './tour/Manager.js';
import { GovernanceManager } from './governance/Manager.js';
import { BimTree } from './bim/tree/Panel.js';
import { BimProperties } from './bim/properties/Panel.js';
import { AlarmManager } from './alarms/Manager.js';
import { SharedDataManager } from './data/shared/Manager.js';
import { BakedLightingEditor } from './model/baked/Editor.js';
import { ComponentDataPanel } from './data/Panel.js';
import { PanelEdgeToggle } from './layout/PanelEdgeToggle.js';
import { RightPanel, type RightPanelTab } from './layout/RightPanel.js';
import { LeftPanel, normalizeLeftPanelTab, type LeftPanelTab } from './layout/LeftPanel.js';
import { EditorErrorBoundary } from './layout/ErrorBoundary.js';
import { ProjectSettingsDialog } from './project/Settings.js';
import { SdkDocsPanel } from './docs/Panel.js';
import { BusinessManager } from './business/Manager.js';
import { ReleaseManager } from './releases/Manager.js';
import { ProjectTransfer, type ProjectTransferHandle } from './project/Transfer.js';
import type { W3DReleaseHost } from '../host/releases.js';
import type { SdkDownloadLinks } from './docs/model.js';
import { assetLibraryRequest, editorPanelRequest, type AssetLibraryRequest, type EditorKeyboardEvent, type EditorPanelRequest, type EditorUICommand, type EditorUICommandResult, type ProjectSerializationOptions } from '../host/interface.js';
import { waitComponentReady, type ComponentReadyRequest } from '../host/readiness.js';
import { callComponentMethod, type ComponentMethodRequest } from '../host/methods.js';
import { createLoadedAssetStore, type LoadedAssetSource } from '../host/loadedAssets.js';
import { executeRuntimeComponentCommand, listRuntimeComponents, type RuntimeComponentCommand } from '../host/runtime/components.js';
import { executeRuntimeVariableCommand, type RuntimeVariableCommand } from '../host/runtime/variables.js';
import type { W3DAgentCommandHandler } from '../host/agent.js';
import type { SceneComponentSettingsAgent } from './properties/AgentSettings.js';
import { createW3DActionPort } from '../host/actions/port.js';

export interface W3DEditorHandle {
    /** 宿主本地动作进入撤销历史，持久化由 save_project 显式发起。 */
    executeW3DAction: ReturnType<typeof createW3DActionPort>['single'];
    executeW3DActions: ReturnType<typeof createW3DActionPort>['batch'];
    executeW3DAgentCommand: W3DAgentCommandHandler;
    getRuntime(): W3DRuntime | null;
    getSceneInstance(): ReturnType<W3DRuntime['getScene']>;
    listSceneComponents(): import('../core/types.js').Config;
    executeComponentCommand(command?: RuntimeComponentCommand, signal?: AbortSignal): Promise<import('../core/types.js').Config>;
    executeVariableCommand(command?: RuntimeVariableCommand): import('../core/types.js').Config;
    executeExplodedViewAction(action?: 'start' | 'reset', componentId?: string): Promise<import('../core/types.js').Config>;
    startExplodedView(componentId?: string): Promise<import('../core/types.js').Config>;
    resetExplodedView(componentId?: string): Promise<import('../core/types.js').Config>;
    whenDocumentReady(document: W3DProject, signal: AbortSignal): Promise<void>;
    getSerializedProjectData(options?: ProjectSerializationOptions): W3DProject;
    hasUnsavedProjectChanges(): boolean;
    handleKeyboardShortcut(event: EditorKeyboardEvent): boolean;
    execute(command: W3DCommand): boolean;
    focus(id?: string): void;
    save(): Promise<void>;
    executeUICommand(command: EditorUICommand): Promise<EditorUICommandResult>;
    importProject(text: string): boolean;
    exportProject(): import('../core/transfer.js').ProjectJSONExport;
    requestImport(): void;
    requestReload(): void;
    openPanel(params: EditorPanelRequest): void;
    openAssetLibrary(params: AssetLibraryRequest): void;
    callComponentMethod(params: ComponentMethodRequest, signal: AbortSignal): ReturnType<typeof callComponentMethod>;
    waitComponentReady(params: ComponentReadyRequest, signal: AbortSignal): ReturnType<typeof waitComponentReady>;
    openSceneAssetPicker(params: { category?: string; scope?: string; keyword?: string }): void;
    openComponentAssetPicker(params: ComponentAssetPickerParams): void;
    getLoadedAssets(): LoadedAssetSource;
    closeComponentAssetPicker(): void;
    openComponentEditorSection(params: ComponentEditorSectionParams): void;
    openModelBakedLighting(params: { componentId?: string; id?: string }): void;
    openManager(params: { manager: string }): void;
    setLeftPanelTab(tab: string): void;
    getLeftPanelTab(): LeftPanelTab;
    setPanelVisibility(panels: { left?: boolean; right?: boolean }): void;
    getPanelVisibility(): { left: boolean; right: boolean };
}
interface RightDock { workspaceRef: Ref<HTMLDivElement>; width: number; header: ReactNode; close(): void }
export interface W3DEditorProps { session: W3DSession; onExport?: (project: W3DProject) => void; host?: ProjectHost; releaseHost?: W3DReleaseHost; onOpenAgent?: () => void; onOpenCliAccess?: () => void; onAgentCommand?: W3DAgentCommandHandler; settingsAgent?: SceneComponentSettingsAgent; onActivate?: () => void; sdkDownloads?: SdkDownloadLinks; toolbarMode?: 'standalone3d' | 'embedded2d'; projectId?: string; assetHost?: AssetHost; runtimeOptions?: W3DRuntimeOptions; ref?: Ref<W3DEditorHandle>; keyboardMode?: 'global' | 'local' | 'none'; layout?: { header?: boolean; toolbar?: boolean; leftPanel?: boolean; rightPanel?: boolean; rightDock?: RightDock; title?: string; closeLabel?: string; closeConfirmation?: 'editor' | 'host' } }
export function W3DEditor(props: W3DEditorProps) { return <FeedbackScope><EditorBody {...props} /></FeedbackScope>; }
function EditorBody({ session, host, releaseHost, onExport, onOpenAgent, onOpenCliAccess, onAgentCommand, settingsAgent, onActivate, sdkDownloads, toolbarMode = 'standalone3d', projectId = '', assetHost, runtimeOptions, ref, keyboardMode = 'global', layout }: W3DEditorProps) {
    const toast = useToast();
    const latestSession = useRef(session); latestSession.current = session;
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const readOnly = session.isReadOnly();
    const viewport = useRef<ViewportHandle>(null), editorRoot = useRef<HTMLElement>(null);
    const transfer = useRef<ProjectTransferHandle>(null);
    const [runtime, setRuntime] = useState<W3DRuntime | null>(null);
    const [libraryOpen, setLibraryOpen] = useState(false);
    const [leftTab, setLeftTab] = useState<LeftPanelTab>('components');
    const componentCount = useRef({ session, count: snapshot.document.components.length });
    useEffect(() => {
        const previous = componentCount.current, count = snapshot.document.components.length;
        componentCount.current = { session, count };
        if (previous.session === session && count > previous.count) setLeftTab('tree');
    }, [session, snapshot.document.components.length]);
    const [inspectorTab, setInspectorTab] = useState<RightPanelTab>('properties');
    const [removeId, setRemoveId] = useState<string | null>(null);
    const [actionError, setActionError] = useState('');
    const changeHistory = (action: 'undo' | 'redo') => {
        try { session[action](); setActionError(''); }
        catch (reason) { setActionError(reason instanceof Error ? reason.message : '历史操作失败'); }
    };
    const [settingsOpen, setSettingsOpen] = useState(false), [closeOpen, setCloseOpen] = useState(false), [eventsEnabled, setEventsEnabled] = useState(runtimeOptions?.eventsEnabled ?? readOnly);
    const settingsReturnFocus = useRef<HTMLElement | null>(null), sdkReturnFocus = useRef<HTMLElement | null>(null);
    const businessReturnFocus = useRef<HTMLElement | null>(null);
    const releaseReturnFocus = useRef<HTMLElement | null>(null);
    const canManageReleases = Boolean(toolbarMode === 'standalone3d' && projectId && host?.supportsReleases === true && releaseHost && session.canPersist());
    useEffect(() => { setEventsEnabled(runtimeOptions?.eventsEnabled ?? readOnly); }, [session, runtimeOptions?.eventsEnabled, readOnly]);
    const openSettings = () => { settingsReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setSettingsOpen(true); };
    const closeDocument = async () => { if (!host?.close) throw new Error('当前宿主未开放关闭编辑器'); await host.close(); };
    const closeEditor = async () => { setActionError(''); try { await closeDocument(); } catch (reason) { if (latestSession.current === session) setActionError(reason instanceof Error ? reason.message : '关闭失败'); } };
    const requestClose = async () => {
        if (!host?.close) throw new Error('当前宿主未开放关闭编辑器');
        if (layout?.closeConfirmation !== 'host' && session.getSnapshot().dirty) { setCloseOpen(true); return true; }
        await closeDocument(); return false;
    };
    const applyEventsEnabled = (enabled: boolean) => { viewport.current?.getRuntime()?.setEventsEnabled(enabled); setEventsEnabled(enabled); };
    const [assetRequest, setAssetRequest] = useState<AssetPickerRequest | null>(null);
    const assetSequence = useRef(0), loadedAssets = useMemo(() => createLoadedAssetStore(), [session, projectId, assetHost]);
    useEffect(() => () => loadedAssets.reset(), [loadedAssets]);
    const [libraryRequest, setLibraryRequest] = useState<(ReturnType<typeof assetLibraryRequest> & { sequence: number }) | undefined>();
    useEffect(() => { setLibraryRequest(undefined); }, [session]);
    const [propertyFocus, setPropertyFocus] = useState<PropertyFocus>({ componentId: '', sequence: 0, section: 'basic' });
    const [leftExpanded, setLeftExpanded] = useState(layout?.leftPanel !== false), [rightExpanded, setRightExpanded] = useState(layout?.rightPanel !== false);
    const rightDock = layout?.rightDock;
    const docked = Boolean(rightDock?.width);
    const rightWidth = rightDock?.width || 320;
    const toggleRight = () => {
        if (docked) rightDock?.close();
        setRightExpanded(value => !value);
    };
    useEffect(() => { if (docked) setRightExpanded(true); }, [docked]);
    const panelId = useId(), leftPanelId = panelId + '-left', rightPanelId = panelId + '-right';
    useEffect(() => { setLeftExpanded(layout?.leftPanel !== false); }, [session, layout?.leftPanel]);
    useEffect(() => { setRightExpanded(layout?.rightPanel !== false); }, [session, layout?.rightPanel]);
    const [bakedEditorId, setBakedEditorId] = useState<string | null>(null), [bakedOpen, setBakedOpen] = useState(false);
    const [managerOpen, setManagerOpen] = useState<'points' | 'camera' | 'variables' | 'assets' | 'governance' | 'alarms' | 'data' | 'sdk' | 'business' | 'releases' | 'trends' | null>(null);
    useEffect(() => { if (toolbarMode === 'embedded2d' && managerOpen === 'sdk') setManagerOpen(null); }, [toolbarMode, managerOpen]);
    useEffect(() => { if (!canManageReleases && managerOpen === 'releases') setManagerOpen(null); }, [canManageReleases, managerOpen]);
    const [areaEditorId, setAreaEditorId] = useState<string | null>(null);
    const [labelEditor, setLabelEditor] = useState<{ id: string; mode: 'list' | 'layout' } | null>(null);
    const [pathEditor, setPathEditor] = useState<{ id: string; kind: 'migration' | 'multi' } | null>(null);
    const [heatmapEditor, setHeatmapEditor] = useState<{ id: string; tab: HeatmapTab } | null>(null);
    const [tourEditorId, setTourEditorId] = useState<string | null>(null);
    const selected = snapshot.document.components.find(item => item.id === snapshot.selection);
    const bakedTarget = snapshot.document.components.find(item => item.id === bakedEditorId && item.type === 'ModelLoader');
    useEffect(() => { if (bakedEditorId && !bakedTarget) { setBakedEditorId(null); setBakedOpen(false); } }, [bakedEditorId, bakedTarget]);
    useEffect(() => { setActionError(''); }, [snapshot.selection]);
    useEffect(() => { setAreaEditorId(null); }, [session]);
    useEffect(() => { setLabelEditor(null); }, [session]);
    useEffect(() => { setPathEditor(null); }, [session]);
    useEffect(() => { setHeatmapEditor(null); }, [session]);
    useEffect(() => { setTourEditorId(null); }, [session]);
    useEffect(() => { if (tourEditorId && !snapshot.document.components.some(item => item.id === tourEditorId)) setTourEditorId(null); }, [tourEditorId, snapshot.document.components]);
    useEffect(() => { if (heatmapEditor && !snapshot.document.components.some(item => item.id === heatmapEditor.id)) setHeatmapEditor(null); }, [heatmapEditor, snapshot.document.components]);
    useEffect(() => { if (pathEditor && !snapshot.document.components.some(item => item.id === pathEditor.id)) setPathEditor(null); }, [pathEditor, snapshot.document.components]);
    useEffect(() => { if (labelEditor && !snapshot.document.components.some(item => item.id === labelEditor.id)) setLabelEditor(null); }, [labelEditor, snapshot.document.components]);
    useEffect(() => { if (areaEditorId && !snapshot.document.components.some(item => item.id === areaEditorId)) setAreaEditorId(null); }, [areaEditorId, snapshot.document.components]);
    useEffect(() => { setLibraryOpen(false); setSettingsOpen(false); setCloseOpen(false); setLeftTab('components'); setInspectorTab('properties'); setAssetRequest(null); setPropertyFocus({ componentId: '', sequence: 0, section: 'basic' }); setBakedEditorId(null); setBakedOpen(false); setManagerOpen(null); setRemoveId(null); setActionError(''); }, [session]);
    useEffect(() => { const open = () => setManagerOpen('camera'); window.addEventListener('editor:open-camera-manager', open); return () => window.removeEventListener('editor:open-camera-manager', open); }, []);
    const saveDocument = async () => {
        const camera = viewport.current?.captureCamera(); if (camera) session.captureCamera(camera);
        const currentRuntime = viewport.current?.getRuntime(); if (currentRuntime) checkpointTrends(session, currentRuntime);
        await session.save();
    };
    const getSerializedProjectData = (options?: ProjectSerializationOptions) => {
        if (!options?.includeRuntime) return session.getSnapshot().document;
        if (latestSession.current !== session || !editorRoot.current) throw new Error('三维编辑器实例已变化或已卸载');
        const project = snapshotTrends(session, viewport.current?.getRuntime() ?? null), camera = viewport.current?.captureCamera();
        return camera ? { ...project, scene: mergeConfig(project.scene, camera) } : project;
    };
    const commandRuntime = () => latestSession.current === session && editorRoot.current ? viewport.current?.getRuntime() ?? null : null;
    const executeExplodedViewAction = (action: 'start' | 'reset' = 'start', componentId = '') => executeRuntimeComponentCommand(session, commandRuntime, { componentType: 'ExplodedView', componentId, method: action === 'reset' ? 'reset' : 'start' });
    const openSceneAssetPicker: W3DEditorHandle['openSceneAssetPicker'] = ({ category = 'hdr', scope = 'project', keyword = '' }) => {
        if (!['hdr', 'image'].includes(category)) throw new Error('场景资源仅支持 HDR 或图片');
        if (!['project', 'public', 'all'].includes(scope)) throw new Error('无效的资源范围');
        session.select(null);
        setInspectorTab('scene'); setRightExpanded(true);
        setAssetRequest({ category, field: category === 'hdr' ? 'hdrUrl' : 'imageUrl', label: category === 'hdr' ? 'HDR 环境' : '背景图片', scope: scope as AssetScope, keyword: keyword.trim(), currentValue: String(readPath(session.getSnapshot().document.scene, category === 'hdr' ? 'background.hdrUrl' : 'background.imageUrl') ?? '') });
    };
    const openComponentAssetPicker: W3DEditorHandle['openComponentAssetPicker'] = params => {
        const current = session.getSnapshot(), request = componentAssetRequest(current.document, current.selection, params);
        session.select(request.componentId); setInspectorTab('properties'); setRightExpanded(true);
        setPropertyFocus(previous => ({ componentId: request.componentId, sequence: previous.sequence + 1, section: 'basic' }));
        setAssetRequest({ ...request, sequence: ++assetSequence.current });
    };
    const closeComponentAssetPicker: W3DEditorHandle['closeComponentAssetPicker'] = () => {
        setAssetRequest(previous => previous?.componentId ? null : previous);
    };
    const openComponentEditorSection: W3DEditorHandle['openComponentEditorSection'] = params => {
        const current = session.getSnapshot(), id = String(params.componentId || params.id || current.selection || '').trim(), component = current.document.components.find(item => item.id === id);
        if (!component) throw new Error(id ? '未找到组件：' + id : '请先选择一个组件');
        const section = componentEditorSection(component, params.section);
        session.select(component.id); setInspectorTab('properties'); setRightExpanded(true);
        setPropertyFocus(previous => ({ componentId: component.id, sequence: previous.sequence + 1, section }));
        if (section === 'label-layout') setLabelEditor({ id: component.id, mode: 'layout' });
    };
    const openModelBakedLighting: W3DEditorHandle['openModelBakedLighting'] = params => {
        const current = session.getSnapshot(), id = String(params.componentId || params.id || current.selection || '').trim(), component = current.document.components.find(item => item.id === id);
        if (!component) throw new Error('请先选择一个模型组件');
        if (component.type !== 'ModelLoader') throw new Error('烘焙纹理配置仅支持模型加载器');
        session.select(component.id); setInspectorTab('properties'); setRightExpanded(true); setAssetRequest(null);
        setPropertyFocus(previous => ({ componentId: component.id, sequence: previous.sequence + 1, section: 'surface' }));
        setBakedEditorId(component.id); setBakedOpen(true);
    };
    const openPanel: W3DEditorHandle['openPanel'] = params => {
        const { side, tab } = editorPanelRequest(params);
        if (side === 'right' && tab === 'ai') { if (!onOpenAgent) throw new Error('当前宿主未开放场景 Agent'); onOpenAgent(); return; }
        if (side === 'left') { setLeftExpanded(true); if (tab) setLeftTab(tab as LeftPanelTab); }
        else { setRightExpanded(true); if (tab) setInspectorTab(tab as RightPanelTab); }
    };
    const openAssetLibrary: W3DEditorHandle['openAssetLibrary'] = params => {
        const request = assetLibraryRequest(params);
        setLibraryRequest(previous => ({ ...request, sequence: (previous?.sequence || 0) + 1 }));
        if (layout?.leftPanel === false) setManagerOpen('assets');
        else { setLeftExpanded(true); setLeftTab('assets'); }
    };
    const openManager: W3DEditorHandle['openManager'] = ({ manager }) => {
        if (['agent', 'sceneAgent', 'assistant'].includes(manager)) { if (!onOpenAgent) throw new Error('当前宿主未开放场景 Agent'); onOpenAgent(); }
        else if (['sdk', 'sdkDocs', 'documentation'].includes(manager)) { if (toolbarMode === 'embedded2d') throw new Error('当前宿主未开放 SDK 文档'); sdkReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setManagerOpen('sdk'); }
        else if (['trends', 'historyTrend', 'history'].includes(manager)) setManagerOpen('trends');
        else if (['business', 'businessRuntime', 'businessTime'].includes(manager)) { businessReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setManagerOpen('business'); }
        else if (['release', 'releases', 'releaseCenter'].includes(manager)) { if (!canManageReleases) throw new Error('当前宿主未开放版本管理'); releaseReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setManagerOpen('releases'); }
        else if (manager === 'settings' || manager === 'projectSettings') openSettings();
        else if (['building', 'buildingPoints', 'points'].includes(manager)) setManagerOpen('points');
        else if (['camera', 'cameraViews', 'view', 'views'].includes(manager)) setManagerOpen('camera');
        else if (['governance', 'largeScene', 'largeSceneGovernance'].includes(manager)) setManagerOpen('governance');
        else if (['variable', 'variables'].includes(manager)) { if (layout?.leftPanel === false) setManagerOpen('variables'); else { setLeftExpanded(true); setLeftTab('variables'); } }
        else if (['data', 'dataSources', 'publicInterfaces'].includes(manager)) setManagerOpen('data');
        else if (['alarm', 'alarms', 'alarmCenter'].includes(manager)) setManagerOpen('alarms');
        else if (['asset', 'assets', 'resources'].includes(manager)) { if (layout?.leftPanel === false) setManagerOpen('assets'); else { setLeftExpanded(true); setLeftTab('assets'); } }
        else throw new Error('此管理器尚未迁入 React：' + manager);
    };
    const previewDocument = async () => {
        if (!host?.preview) throw new Error('当前宿主未开放项目预览');
        const camera = viewport.current?.captureCamera(); if (camera) session.captureCamera(camera);
        await host.preview({ snapshot: getSerializedProjectData({ includeRuntime: true }) });
    };
    const executeUICommand = async (command: EditorUICommand): Promise<EditorUICommandResult> => {
        if (latestSession.current !== session || !editorRoot.current) throw new Error('三维编辑器实例已变化或已卸载');
        setActionError('');
        try {
            switch (command.type) {
                case 'save_project': await saveDocument(); break;
                case 'export_project': {
                    if (!transfer.current) throw new Error('工程文件入口尚未挂载');
                    return { accepted: true, filename: transfer.current.downloadProject().filename };
                }
                case 'project_exported': {
                    if (!transfer.current) throw new Error('工程文件入口尚未挂载');
                    onExport?.(normalizeW3DProject(asRecord(parseProjectJSON(transfer.current.exportProject().contents))));
                    break;
                }
                case 'import_project':
                case 'reload_project': {
                    if (!transfer.current) throw new Error('工程文件入口尚未挂载');
                    if (command.type === 'import_project') transfer.current.requestImport(); else transfer.current.requestReload();
                    return { accepted: true, awaitingInput: true };
                }
                case 'preview_project': await previewDocument(); break;
                case 'close_editor': return { accepted: true, ...(await requestClose() ? { awaitingInput: true } : {}) };
                case 'apply_project_settings': {
                    const { eventSystemEnabled, ...settings } = command.params.settings;
                    session.execute({ type: 'update_project_settings', settings });
                    if (eventSystemEnabled !== undefined) applyEventsEnabled(eventSystemEnabled);
                    break;
                }
                case 'open_ai_assistant': openManager({ manager: 'sceneAgent' }); return { accepted: true, awaitingInput: true };
                case 'open_manager': openManager(command.params); return { accepted: true, awaitingInput: true };
                case 'open_release_center': openManager({ manager: 'releaseCenter' }); return { accepted: true, awaitingInput: true };
                case 'open_project_settings': openSettings(); return { accepted: true, awaitingInput: true };
                case 'open_sdk_docs': openManager({ manager: 'sdk' }); return { accepted: true, awaitingInput: true };
                default: throw new Error('未知的三维工具栏命令');
            }
            return { accepted: true };
        } catch (reason) {
            if (latestSession.current === session && editorRoot.current) setActionError(reason instanceof Error ? reason.message : '工具栏操作失败');
            throw reason;
        }
    };
    const actionOwner = useMemo(() => ({ session, projectId, assetHost }), [session, projectId, assetHost]), latestActionOwner = useRef(actionOwner);
    latestActionOwner.current = actionOwner;
    const actionMethods = useRef<W3DEditorHandle | null>(null);
    const togglePanel = (input: import('../core/types.js').Config) => {
        if (input.panel === 'left') setLeftExpanded(value => typeof input.visible === 'boolean' ? input.visible : !value);
        else if (input.panel === 'right') setRightExpanded(value => typeof input.visible === 'boolean' ? input.visible : !value);
        else throw new Error('无效的面板名称');
    };
    const actions = useMemo(() => createW3DActionPort({ session, projectId, assetHost, current: () => latestActionOwner.current === actionOwner && latestSession.current === session && Boolean(editorRoot.current), runtime: () => viewport.current?.getRuntime() ?? null, ports: () => ({ ...actionMethods.current!, togglePanel }) }), [actionOwner]);
    useImperativeHandle(ref, () => { const handle: W3DEditorHandle = { getRuntime: () => viewport.current?.getRuntime() ?? null,
        executeW3DAction: actions.single, executeW3DActions: actions.batch,
        executeW3DAgentCommand: async (text, options) => {
            if (latestSession.current !== session || !editorRoot.current) throw new Error('三维编辑器实例已变化或已卸载');
            if (!onAgentCommand) throw new Error('当前宿主未开放场景 Agent 命令');
            return onAgentCommand(text, options);
        },
        getSceneInstance: () => commandRuntime()?.getScene() ?? null, listSceneComponents: () => listRuntimeComponents(session, commandRuntime()),
        executeComponentCommand: (command, signal) => executeRuntimeComponentCommand(session, commandRuntime, command, signal),
        executeVariableCommand: command => executeRuntimeVariableCommand(commandRuntime(), command), executeExplodedViewAction,
        startExplodedView: id => executeExplodedViewAction('start', id), resetExplodedView: id => executeExplodedViewAction('reset', id),
        openPanel, openAssetLibrary, waitComponentReady: (params, signal) => waitComponentReady(session, () => viewport.current?.getRuntime() ?? null, params, signal),
        callComponentMethod: (params, signal) => callComponentMethod(session, () => viewport.current?.getRuntime() ?? null, params, signal),
        whenDocumentReady: (document, signal) => viewport.current ? viewport.current.whenDocumentReady(document, signal) : Promise.reject(new Error('三维画布尚未挂载')),
        getSerializedProjectData, hasUnsavedProjectChanges: () => session.getSnapshot().dirty, handleKeyboardShortcut, execute: session.execute,
        importProject: text => { if (!transfer.current) throw new Error('工程文件入口尚未挂载'); return transfer.current.importProject(text); },
        exportProject: () => { if (!transfer.current) throw new Error('工程文件入口尚未挂载'); return transfer.current.exportProject(); },
        requestImport: () => { if (!transfer.current) throw new Error('工程文件入口尚未挂载'); transfer.current.requestImport(); },
        requestReload: () => { if (!transfer.current) throw new Error('工程文件入口尚未挂载'); transfer.current.requestReload(); },
        focus: id => viewport.current?.focus(id), save: saveDocument, executeUICommand, openSceneAssetPicker, openComponentAssetPicker, getLoadedAssets: () => loadedAssets, closeComponentAssetPicker, openComponentEditorSection, openModelBakedLighting, openManager,
        setLeftPanelTab: tab => { setLeftExpanded(true); setLeftTab(normalizeLeftPanelTab(tab)); }, getLeftPanelTab: () => leftTab,
        getPanelVisibility: () => ({ left: leftExpanded, right: rightExpanded }), setPanelVisibility: panels => { if (panels.left !== undefined) setLeftExpanded(panels.left); if (panels.right !== undefined) setRightExpanded(panels.right); } }; actionMethods.current = handle; return handle; });
    const save = async () => {
        setActionError('');
        try { await saveDocument(); if (latestSession.current === session && editorRoot.current) toast.success('工程已保存'); }
        catch (reason) { setActionError(reason instanceof Error ? reason.message : '保存失败'); }
    };
    const preview = async () => {
        setActionError('');
        try { await previewDocument(); }
        catch (reason) { setActionError(reason instanceof Error ? reason.message : '预览失败'); }
    };
    const handleKeyboardShortcut = (event: EditorKeyboardEvent) => {
        if (event.defaultPrevented || event.altKey) return false;
        const key = event.key.toLowerCase(), target = event.target instanceof HTMLElement ? event.target : null;
        const input = target?.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="combobox"],[role="listbox"],[role="option"],[role="checkbox"],[role="switch"],[role="slider"],[role="spinbutton"]');
        if (key === 'delete' && !event.ctrlKey && !event.metaKey) {
            const dialog = target?.closest('[role="dialog"]');
            if (input || target?.closest('[role="menu"]') || dialog && !dialog.contains(editorRoot.current)) return false;
            event.preventDefault();
            const current = session.getSnapshot(), component = current.document.components.find(item => item.id === current.selection);
            if (component && !component.locked) {
                try { session.execute({ type: 'remove_component', id: component.id }); setActionError(''); }
                catch (reason) { setActionError(reason instanceof Error ? reason.message : '删除组件失败'); }
            }
            return true;
        }
        if (!(event.ctrlKey || event.metaKey) || !['s', 'z', 'y'].includes(key)) return false;
        if (key === 's') { event.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); void save(); }
        else if (!input) { event.preventDefault(); changeHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo'); }
        return true;
    };
    useEffect(() => {
        const beforeUnload = (event: BeforeUnloadEvent) => { if (needsSceneLeaveConfirmation(session)) { event.preventDefault(); event.returnValue = ''; } };
        window.addEventListener('beforeunload', beforeUnload); if (keyboardMode === 'global') window.addEventListener('keydown', handleKeyboardShortcut);
        return () => { window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('keydown', handleKeyboardShortcut); };
    });
    const add = (type: string) => {
        try { session.execute({ type: 'add_component', component: createDocumentComponent(type, session.getSnapshot().document.components) }); setActionError(''); setLibraryOpen(false); }
        catch (reason) {
            const capability = getComponentCapability(type, session.getSnapshot().document.components);
            setActionError(capability.reason === 'unique' ? `场景中已存在 ${capability.displayName}，该组件只能添加一个实例` : !capability.registered ? '当前宿主尚未支持该组件' : reason instanceof Error ? reason.message : '添加失败');
        }
    };
    return <section ref={editorRoot} inert={snapshot.applying || snapshot.agentExecuting} aria-busy={snapshot.applying || snapshot.agentExecuting} onPointerDownCapture={onActivate} onFocusCapture={onActivate} id={panelId + '-editor'} className="w3dr-editor" style={{ gridTemplateRows: `${layout?.header === false ? 0 : 56}px ${layout?.toolbar === false ? 0 : 40}px auto minmax(0, 1fr) 24px` }} onKeyDownCapture={event => {
        if (keyboardMode === 'local' && handleKeyboardShortcut(event)) event.stopPropagation();
    }}>
        <EditorErrorBoundary label="顶部工具栏" resetKey={session} className="w3dr-topbar-error" style={{ gridRow: 'span 2', display: layout?.header === false && layout?.toolbar === false ? 'none' : undefined }} onError={error => setActionError(error.message)}>
        <header className="w3dr-header" style={{ display: layout?.header === false ? 'none' : undefined }}><div className="w3dr-header-title"><Dialog open={closeOpen} onOpenChange={setCloseOpen}><IconButton label={layout?.closeLabel || '返回项目'} disabled={!host?.close} onClick={() => { void requestClose().catch(reason => setActionError(reason instanceof Error ? reason.message : '关闭失败')); }}><ArrowLeft size={17} /></IconButton><DialogContent title="关闭编辑器" description="当前有未保存的更改，确定要关闭吗？"><div className="w3dr-dialog-actions"><Button onClick={() => setCloseOpen(false)}>取消</Button><Button variant="danger" onClick={() => { setCloseOpen(false); void closeEditor(); }}>关闭编辑器</Button></div></DialogContent></Dialog>
            <Box size={18} /><strong>{layout?.title || snapshot.document.name}</strong><Badge tone="accent">3D</Badge></div>
            <div className="w3dr-actions">{toolbarMode === 'standalone3d' && <><span><SaveStatus state={snapshot.saveState} error={snapshot.error || undefined} lastSavedAt={snapshot.lastSavedAt} /></span>
                {onOpenCliAccess && <Button onClick={onOpenCliAccess}>Agent 接入</Button>}<Button disabled={!host?.preview} onClick={() => { void preview(); }}><Eye size={15} />预览</Button>{canManageReleases && <Button onClick={() => openManager({ manager: 'releaseCenter' })}>发布</Button>}</>}
                <Button variant="primary" disabled={snapshot.saving} onClick={() => { void save(); }}><Save size={15} />保存</Button></div>
        </header>
        <div className="w3dr-toolbar" style={{ display: layout?.toolbar === false ? 'none' : undefined }}><ProjectTransfer ref={transfer} session={session} host={host} onExport={onExport} getCamera={() => viewport.current?.captureCamera() ?? null} getProject={() => getSerializedProjectData({ includeRuntime: true })} onError={setActionError} /><Button size="sm" onClick={() => { if (layout?.leftPanel === false) setLibraryOpen(true); else { setLeftExpanded(true); setLeftTab('components'); } }}><Plus size={15} />添加组件</Button><span className="w3dr-divider" />
            <span className="w3dr-tool-group"><IconButton label="撤销" disabled={!snapshot.canUndo} onClick={() => changeHistory('undo')}><Undo2 size={16} /></IconButton>
            <IconButton label="重做" disabled={!snapshot.canRedo} onClick={() => changeHistory('redo')}><Redo2 size={16} /></IconButton></span>
            <IconButton label="聚焦选中组件" disabled={!selected} onClick={() => viewport.current?.focus(selected?.id)}><Focus size={16} /></IconButton>
            <IconButton label="删除选中组件" disabled={!selected || selected.locked} onClick={() => setRemoveId(selected?.id || null)}><Trash2 size={16} /></IconButton>
            <Button size="sm" onClick={() => openManager({ manager: 'buildingPoints' })}>点位管理</Button>
            {onOpenAgent && <Button data-scene-agent-trigger size="sm" onClick={() => { try { openManager({ manager: 'sceneAgent' }); } catch (reason) { setActionError(reason instanceof Error ? reason.message : '打开场景 Agent 失败'); } }}>场景 Agent</Button>}
            <Button size="sm" onClick={() => openManager({ manager: 'camera' })}>视角管理</Button>
            <Button size="sm" onClick={() => openManager({ manager: 'variables' })}>变量管理</Button>
            <Button size="sm" onClick={() => openManager({ manager: 'assets' })}>资源管理</Button>
            <Button size="sm" onClick={() => openManager({ manager: 'governance' })}>大场景治理</Button>
            <Button size="sm" onClick={() => openManager({ manager: 'business' })}>业务与时间</Button>{canManageReleases && <Button size="sm" onClick={() => openManager({ manager: 'releaseCenter' })}>版本与发布</Button>}
            <Button size="sm" onClick={() => openManager({ manager: 'trends' })}>历史趋势</Button><Button size="sm" onClick={() => openManager({ manager: 'alarms' })}>告警中心</Button><Button size="sm" onClick={() => openManager({ manager: 'data' })}>数据源管理</Button>{toolbarMode === 'standalone3d' && <IconButton label="SDK 文档" onClick={() => openManager({ manager: 'sdk' })}><BookOpen size={15} /></IconButton>}<IconButton label="项目设置" onClick={openSettings}><Settings size={15} /></IconButton>
            <span className="w3dr-tool-group" role="group" aria-label="面板显示"><Button size="sm" aria-pressed={leftExpanded} onClick={() => setLeftExpanded(value => !value)}>左栏</Button><Button size="sm" aria-pressed={docked || rightExpanded} onClick={toggleRight}>右栏</Button></span>
            <span className="w3dr-toolbar-status">{snapshot.document.components.length} 个组件</span></div>
        </EditorErrorBoundary>
        {actionError && <div className="w3dr-error w3dr-action-error" role="alert">{actionError}</div>}
        <div ref={rightDock?.workspaceRef} className="w3dr-workspace" style={{ gridTemplateColumns: `${leftExpanded ? '260px ' : ''}minmax(0, 1fr)${docked || rightExpanded ? ' ' + rightWidth + 'px' : ''}` }}>
            <LeftPanel id={leftPanelId} expanded={leftExpanded} tab={leftTab} onTabChange={setLeftTab} resetKey={session} onError={error => setActionError(error.message)} content={{
                components: <ComponentLibrary session={session} onAdd={add} />,
                tree: <SceneTree session={session} onSelect={id => { runtime?.getBim().selectComponent(id); session.select(id); if (!id) { setInspectorTab('scene'); setRightExpanded(true); } }} focus={id => viewport.current?.focus(id)} add={() => setLeftTab('components')} />,
                assets: <AssetLibrary request={libraryRequest} projectId={projectId} host={assetHost} runtimeOptions={runtimeOptions} onUse={asset => { session.execute(assetCommand(asset, session.getSnapshot().document)); componentCount.current = { session, count: session.getSnapshot().document.components.length }; if (asset.category === 'model' || asset.category === 'geojson') setLeftTab('tree'); }} />,
                variables: <VariableManager session={session} inline active={leftTab === 'variables'} />,
                bim: <BimTree session={session} runtime={runtime} />
            }} />
            <PanelEdgeToggle side="left" expanded={leftExpanded} controls={leftPanelId} width={260} onToggle={() => setLeftExpanded(value => !value)} />
            <EditorErrorBoundary label="三维画布" resetKey={session} onError={error => setActionError(error.message)}><Viewport session={session} readOnly={readOnly} ref={viewport} runtimeOptions={{ ...runtimeOptions, eventsEnabled }} onRuntime={setRuntime} onOpenMesh={id => openComponentEditorSection({ componentId: id, section: 'modelloader' })} /></EditorErrorBoundary>
            <PanelEdgeToggle side="right" expanded={docked || rightExpanded} controls={rightPanelId} width={rightWidth} onToggle={toggleRight} />
            <RightPanel id={rightPanelId} expanded={rightExpanded} covered={docked} header={rightDock?.header} tab={inspectorTab} onTabChange={setInspectorTab} resetKey={session} onError={error => setActionError(error.message)} content={{
                properties: selected ? <ComponentInspector key={selected.id} component={selected} session={session} runtime={runtime} focusProperty={propertyFocus.componentId === selected.id ? propertyFocus : undefined} assets={{ projectId, host: assetHost, assetUrlResolver: runtimeOptions?.assetUrlResolver }} openAsset={setAssetRequest} openBaked={() => { setBakedEditorId(selected.id); setBakedOpen(true); }} openAreas={() => setAreaEditorId(selected.id)} openLabels={mode => setLabelEditor({ id: selected.id, mode })} openPaths={kind => setPathEditor({ id: selected.id, kind })} openHeatmap={tab => setHeatmapEditor({ id: selected.id, tab })} openTour={() => setTourEditorId(selected.id)} settingsAgent={settingsAgent} onError={setActionError} /> : <EmptyState title="请选择组件" description="选择组件查看属性，或打开场景设置。" action={<Button onClick={() => setInspectorTab('scene')}>打开场景设置</Button>} />,
                events: <ComponentEvents key={selected?.id} component={selected} session={session} runtime={runtime} />,
                data: selected ? <ComponentDataPanel key={selected.id} component={selected} session={session} runtime={runtime} /> : <EmptyState title="请选择组件" description="选择组件后配置数据接入。" />,
                bim: <BimProperties session={session} runtime={runtime} />,
                scene: <SceneInspector session={session} openAsset={setAssetRequest} focusBackground={Boolean(assetRequest && !assetRequest.componentId)} pickPoint={onPick => { if (!viewport.current) throw new Error('场景尚未就绪'); return viewport.current.pickPoint(onPick); }} />
            }} />
        </div>
        <footer className="w3dr-status"><span>{selected?.name || '场景'}{selected?.locked ? ' · 已锁定' : ''}</span><span>工程版本 {snapshot.revision}</span></footer>
        <ResourcePicker request={assetRequest} projectId={projectId} host={assetHost} loadedAssets={loadedAssets} assetUrlResolver={runtimeOptions?.assetUrlResolver} onClose={() => setAssetRequest(null)} onConfirm={asset => {
            if (!assetRequest) return;
            if (assetRequest.componentId) {
                const component = session.getSnapshot().document.components.find(item => item.id === assetRequest.componentId);
                if (!component) throw new Error('组件已移除');
                session.execute({ type: 'update_component', id: component.id, config: componentAssetPatch(component, assetRequest.field, asset) });
            }
            else session.execute({ type: 'update_scene', config: { background: { type: assetRequest.category === 'hdr' ? 'hdr' : 'image', [assetRequest.field]: asset.url } } });
        }} />
        {tourEditorId && snapshot.document.components.some(item => item.id === tourEditorId) && <TourManager key={tourEditorId} componentId={tourEditorId} session={session} runtime={runtime} onClose={() => setTourEditorId(null)} />}
        {bakedTarget && <BakedLightingEditor key={bakedTarget.id} component={bakedTarget} session={session} runtime={runtime} assets={{ projectId, host: assetHost, assetUrlResolver: runtimeOptions?.assetUrlResolver }} open={bakedOpen} onClose={() => setBakedOpen(false)} />}
        {heatmapEditor && snapshot.document.components.some(item => item.id === heatmapEditor.id) && <HeatmapManager key={heatmapEditor.id} componentId={heatmapEditor.id} tab={heatmapEditor.tab} session={session} onClose={() => setHeatmapEditor(null)} />}
        {pathEditor && snapshot.document.components.some(item => item.id === pathEditor.id) && <PathManager key={pathEditor.id} componentId={pathEditor.id} kind={pathEditor.kind} session={session} onClose={() => setPathEditor(null)} pickPoint={onPick => { if (!viewport.current) throw new Error('场景尚未就绪'); return viewport.current.pickPoint(onPick); }} />}
        {labelEditor && snapshot.document.components.some(item => item.id === labelEditor.id) && (labelEditor.mode === 'list' ? <LabelManager key={labelEditor.id} componentId={labelEditor.id} session={session} onClose={() => setLabelEditor(null)} pickPoint={onPick => { if (!viewport.current) throw new Error('场景尚未就绪'); return viewport.current.pickPoint(onPick); }} /> : <LabelLayout key={labelEditor.id} componentId={labelEditor.id} session={session} runtime={runtime} onClose={() => setLabelEditor(null)} />)}
        {areaEditorId && snapshot.document.components.some(item => item.id === areaEditorId) && <AreaManager key={areaEditorId} componentId={areaEditorId} session={session} onClose={() => setAreaEditorId(null)} pickPoint={onPick => { if (!viewport.current) throw new Error('场景尚未就绪'); return viewport.current.pickPoint(onPick); }} />}
        {managerOpen === 'points' && <PointManager session={session} onClose={() => setManagerOpen(null)} pickPoint={onPick => { if (!viewport.current) throw new Error('场景尚未就绪'); return viewport.current.pickPoint(onPick); }} />}
        {managerOpen === 'camera' && <CameraViewManager session={session} getRuntime={() => viewport.current?.getRuntime() ?? null} onClose={() => setManagerOpen(null)} />}
        {managerOpen === 'governance' && <GovernanceManager session={session} runtime={runtime} onClose={() => setManagerOpen(null)} />}
        {toolbarMode === 'standalone3d' && managerOpen === 'sdk' && <Dialog open onOpenChange={open => { if (!open) setManagerOpen(null); }}><DialogContent title="SDK 文档" description="查看组件公开方法、配置和 SDK 接入示例。" className="w3dr-sdk-dialog" onCloseAutoFocus={event => { if (sdkReturnFocus.current?.isConnected) { event.preventDefault(); sdkReturnFocus.current.focus(); } }}><SdkDocsPanel session={session} downloads={sdkDownloads} /></DialogContent></Dialog>}
        {settingsOpen && <ProjectSettingsDialog session={session} eventsEnabled={eventsEnabled} onEventsChange={applyEventsEnabled} onClose={() => setSettingsOpen(false)} returnFocus={settingsReturnFocus.current} />}
        {managerOpen === 'trends' && <HistoryTrendManager key={projectId} session={session} runtime={runtime} onClose={() => setManagerOpen(null)} />}
        {managerOpen === 'business' && <BusinessManager key={projectId} session={session} onClose={() => setManagerOpen(null)} returnFocus={businessReturnFocus.current} />}
        {canManageReleases && releaseHost && managerOpen === 'releases' && <ReleaseManager key={projectId} session={session} projectId={projectId} host={releaseHost} save={saveDocument} onClose={() => setManagerOpen(null)} returnFocus={releaseReturnFocus.current} />}
        {managerOpen === 'variables' && <VariableManager session={session} onClose={() => setManagerOpen(null)} />}
        {managerOpen === 'data' && <SharedDataManager session={session} runtime={runtime} onClose={() => setManagerOpen(null)} />}{managerOpen === 'alarms' && <AlarmManager session={session} runtime={runtime} onClose={() => setManagerOpen(null)} />}
        <Modal open={managerOpen === 'assets'} onOpenChange={open => { if (!open) setManagerOpen(null); }} title="资源管理" description="管理场景使用的模型、纹理、环境与地理数据。" width="min(1100px, calc(100vw - 48px))" className="w3dr-asset-manager-dialog">{managerOpen === 'assets' && <AssetLibrary request={libraryRequest} projectId={projectId} host={assetHost} runtimeOptions={runtimeOptions} allowDrag={false} onUse={asset => session.execute(assetCommand(asset, session.getSnapshot().document))} />}</Modal>
        <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}><DialogContent title="添加三维组件" description="选择当前场景支持的组件。唯一组件添加后将禁用。">
            <ComponentLibrary session={session} onAdd={add} allowDrag={false} />
        </DialogContent></Dialog>
        <ConfirmDialog key={removeId || 'no-removal'} open={removeId !== null} onOpenChange={open => { if (!open) setRemoveId(null); }} title="删除组件" message={'确定删除“' + (snapshot.document.components.find(item => item.id === removeId)?.name || '') + '”？可通过撤销恢复。'} variant="danger" confirmText="删除" onConfirm={() => { if (removeId) session.execute({ type: 'remove_component', id: removeId }); }} />
    </section>;
}
