export type Config = Record<string, unknown>;
export type BindingProperty = 'position' | 'rotation' | 'scale' | 'visible' | 'previewVisible' | 'locked';
export interface W3DComponent extends Config {
    id: string;
    name: string;
    type: string;
    config: Config;
    visible: boolean;
    previewVisible: boolean;
    locked: boolean;
}
export interface W3DProject extends Config {
    schemaVersion: number;
    name: string;
    scene: Config;
    components: W3DComponent[];
}
export type W3DCommand =
    | import('./trend/commands.js').TrendStateCommand
    | import('./transfer.js').ReplaceProjectCommand
    | import('./business.js').BusinessRuntimeCommand
    | import('./settings.js').ProjectSettingsCommand
    | import('./events.js').ComponentEventsCommand
    | import('./data.js').ProjectDataSourceCommand
    | import('./data.js').ComponentDataBindingCommand
    | import('./alarms.js').AlarmRuleCommand
    | import('./alarms.js').AlarmNotificationsCommand
    | import('./bim.js').BimImportCommand
    | import('./bim.js').BimUpdateCommand
    | import('./bim.js').BimPresetsCommand
    | { type: 'add_component'; component: W3DComponent }
    | { type: 'update_component'; id: string; config: Config }
    | { type: 'update_production'; id: string; config: Config; businessRuntime: Config }
    | { type: 'update_floors'; id: string; config: { floorMap: Config; floorOrder: string[]; customOffsets: Config; selectedLoaderId: string | null } }
    | { type: 'update_camera_styles'; id: string; typeStyles: Config; points: Config[] }
    | { type: 'update_marker_types'; id: string; types: Config[]; points: Config[]; typeStateStyles: Config }
    | { type: 'update_marker_snapshot'; id: string; snapshot: unknown }
    | { type: 'update_model_baked_lighting'; id: string; config: Config; expectedBakedLighting: unknown; expectedUrl: unknown }
    | { type: 'update_model_interaction'; id: string; names: unknown[]; expectedInteractiveMeshes: unknown; expectedUrl: unknown }
    | { type: 'update_component_state'; id: string; patch: Partial<Pick<W3DComponent, 'name' | 'visible' | 'previewVisible' | 'locked'>> }
    | { type: 'remove_component'; id: string }
    | { type: 'duplicate_component'; id: string }
    | { type: 'clear_components' }
    | { type: 'upsert_variable'; id?: string; variable: Config }
    | { type: 'remove_variable'; id: string }
    | { type: 'import_variables'; variables: Config[]; merge: boolean }
    | { type: 'update_component_binding'; id: string; property: string; name: string | null; expectedCurrent?: unknown }
    | { type: 'update_scene'; config: Config }
    | { type: 'update_ui'; config: Config }
    | { type: 'update_building_points'; points?: Config[]; coordinateSystem?: Config }
    | { type: 'update_governance_manifest'; manifest: Config }
    | { type: 'update_camera_views'; views: Config[]; currentViewId: string | null; camera?: Config; controls?: Config }
    | { type: 'rename_project'; name: string };
export interface CanvasSubSelection { componentId: string; targetType: 'marker-point' | 'mesh'; targetId: string; meshMeta?: { meshName: string; nodePath: string; rawName: string } }
export interface W3DSnapshot {
    document: W3DProject;
    selection: string | null;
    trafficSelection: { componentId: string; deviceId: string } | null;
    canvasSubSelection: CanvasSubSelection | null;
    dirty: boolean;
    canUndo: boolean;
    canRedo: boolean;
    saving: boolean;
    applying: boolean;
    agentExecuting: boolean;
    saveState: 'saved' | 'dirty' | 'saving' | 'conflict' | 'failed';
    lastSavedAt?: string | null;
    error: string | null;
    revision: number;
}
export type PersistProject = (request: {
    projectData: W3DProject; expectedRevision: number; signal: AbortSignal; origin?: 'user' | 'agent';
}) => Promise<{ draftRevision: number; lastSavedAt?: string | number | null }>;
