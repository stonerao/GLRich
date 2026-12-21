import type { IndustrialWorkspace, IndustrialWorkspaceScope } from './registry';
import type { IndustrialControlOption, IndustrialControlSnapshot } from '../controls/model';
import type { IndustrialHostState } from '../../w3d/industrial/model';
import type { ScreenComponent as CreateComponentType } from '@w3d/screen-core';
import type { DashboardSnapshot } from './dashboard';
export type WorkspaceRole = 'ledgerSummary' | 'nearbyPeople' | 'entities' | 'status' | 'events' | 'summary' | 'metrics' | 'trend' | 'records' | 'ledger' | 'tasks' | 'alarms' | 'observations' | 'details' | 'monitor' | 'production' | 'render' | 'demo' | 'task' | 'info' | 'left' | 'right';
export interface WorkspaceBinding {
    componentId: string;
    workspace: IndustrialWorkspace | 'monitor';
    role: WorkspaceRole;
    process?: string;
    metricRef?: string;
    groupRef?: string;
    seriesGroupRef?: string;
    seriesRef?: string;
    overlayId?: string;
    containerId?: string;
    tabKey?: string;
}
export const workspaceAssemblyCapabilities = ['workspace-native-containers', 'workspace-process-visibility', 'workspace-cad-navigation', 'pivot-record-view', 'workspace-visual-walk-controls', 'workspace-trend-panel', 'workspace-cockpit-navigation', 'workspace-cockpit-panels'] as const;
export interface WorkspaceOption extends IndustrialControlOption {
    variant?: 'controls' | 'workspace' | 'trend-panel' | 'workspace-panel';
    panelSide?: 'left' | 'right';
    cockpitPages?: Array<{
        label: string;
        action: 'overview' | 'monitor' | 'business';
        process?: string;
        disabled?: boolean;
    }>;
    footerText?: string;
    workspaceBindings: WorkspaceBinding[];
    defaultWorkspace?: IndustrialWorkspace;
    process?: string;
    feature?: string;
    syncRoute?: boolean;
    cameraPresetRefs?: {
        overview?: string;
        detail?: string;
    };
    dashboardDays?: 7 | 30;
    cadRef?: string;
    walkRef?: string;
    lightingRef?: string;
}
export interface ProcessEntry {
    ref: string;
    name: string;
    shortName: string;
    features: Array<{
        id: string;
        name: string;
        effect: string;
    }>;
    routeRefs: string[];
}
export interface BusinessObject {
    id: string;
    name: string;
    sourceEntityId?: string;
    processId?: string;
    state?: string;
    issue?: string;
    metrics?: Array<{
        id: string;
        name: string;
        value: number | null;
        unit: string;
    }>;
    [key: string]: any;
}
export interface WorkspaceSnapshot {
    ready: boolean;
    factsReady: boolean;
    sessionId?: string;
    version?: number;
    date?: string;
    scenario?: string;
    today?: string;
    timeZone?: string;
    processes: ProcessEntry[];
    process?: ProcessEntry;
    features?: ProcessEntry['features'];
    feature?: string;
    entities: BusinessObject[];
    allEntities: BusinessObject[];
    selected?: BusinessObject | null;
    summary?: Array<{
        ref?: string;
        name: string;
        value: number | null;
        unit: string;
        entityRef?: string;
        metricRef?: string;
        denominatorRef?: string;
        factor?: number;
    }>;
    trend?: {
        id: string;
        name: string;
        unit: string;
        domain?: string;
        axisType?: string;
        points: Array<{
            time: string | number;
            timestamp?: number;
            label?: string;
            value: number | null;
        }>;
    } | null;
    ledger?: Record<string, any> | null;
    records?: Array<Record<string, any>>;
    tasks?: any[] | null;
    alarms?: any[] | null;
    inspections?: any[] | null;
    dashboard?: DashboardSnapshot | null;
}
export interface WorkspaceState {
    workspace: IndustrialWorkspace;
    process: string;
    feature: string;
    date: string;
    selectedId: string;
    metricRef: string;
    keyword: string;
    area: string;
    category: string;
    onlyIssues: boolean;
    inspectionKind: string;
    hiddenIds: string[];
    favorites: string[];
    context: IndustrialHostState | null;
    controls: IndustrialControlSnapshot | null;
    data: WorkspaceSnapshot | null;
    details: Record<string, any> | null;
    pending: boolean;
    busy: boolean;
    error: string;
    notice: string;
    sceneOnly: boolean;
    dialog: string;
    days: 7 | 30;
    cadActive: boolean;
    visibilityRefs?: string[];
    dashboardMetricRef: string;
    dashboardDays: 7 | 30;
    dashboardSeries: Record<string, string>;
    tour: {
        enabled: boolean;
        kind: 'inspection' | 'monitor';
        index: number;
        owner: string;
    };
    activePanels: Record<string, boolean>;
}
export interface WorkspaceDependencies {
    overlays: import('../../runtime/overlays').PageRuntimeOverlays;
    workbenches: import('./registry').IndustrialWorkbenchRegistry;
    nativeControls: ReturnType<typeof import('../nativeControls').createNativeWorkspaceRegistry>;
    industrialEntries: ReturnType<typeof import('../entry').createIndustrialEntryRegistry>;
    option(): WorkspaceOption;
    components(): CreateComponentType[];
    scope(): IndustrialWorkspaceScope | null;
    sceneId(): string;
    current?(): boolean;
    request(input: Record<string, any>): Promise<any>;
    releaseProduction(owner: string): Promise<void>;
    loadFacts(context: IndustrialHostState, signal: AbortSignal): Promise<{
        sessionId: string;
        version: number;
        tasks: any[];
        alarms: any[];
        inspections: any[];
    }>;
    setLayer(layer: number): void;
    route(query: Record<string, string | undefined>, replace: boolean): Promise<void>;
    storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
    changed(): void;
}
export const workspaceLayers = { operations: 1, business: 2, dashboard: 3, production: 4, monitor: 5, cad: 6 } as const;
export function visibleOperations(state: WorkspaceState, sourceOnly = false): BusinessObject[] {
    const actual = [...state.controls?.trackers || [], ...state.controls?.patrols || []].filter(source => !state.visibilityRefs || state.visibilityRefs.includes(source.ref)).flatMap(source => source.status.visibility?.entities || []);
    return (state.controls?.controls?.objects || []).filter(entity => {
        if (!sourceOnly && actual.length && !actual.some(item => item.id === entity.id && item.visible))
            return false;
        if (state.hiddenIds.includes(entity.id))
            return false;
        if (state.category !== 'all' && entity.type !== state.category && !(state.category === 'inspection' && ['drone', 'robot'].includes(entity.type)))
            return false;
        if (state.category === 'inspection' && state.inspectionKind !== 'all' && entity.type !== state.inspectionKind)
            return false;
        if (state.onlyIssues && !entity.issue && !entity.offline)
            return false;
        const fields = entity as BusinessObject;
        if (state.area && fields.area !== state.area)
            return false;
        return `${entity.name} ${fields.owner || ''} ${fields.code || ''} ${fields.area || ''}`.toLowerCase().includes(state.keyword.toLowerCase());
    });
}
export function createWorkspaceState(option: WorkspaceOption): WorkspaceState {
    return { cadActive: false, dashboardMetricRef: '', dashboardDays: option.dashboardDays || 30, dashboardSeries: {}, workspace: option.defaultWorkspace || 'operations', process: option.process || '', feature: option.feature || '', date: '', selectedId: '', metricRef: '', keyword: '', area: '', category: 'all', onlyIssues: false, inspectionKind: 'all', hiddenIds: [], favorites: [], context: null, controls: null, data: null, details: null, pending: true, busy: false, error: '', notice: '', sceneOnly: false, dialog: '', days: 7, tour: { enabled: false, kind: 'inspection', index: -1, owner: '' }, activePanels: {} };
}
