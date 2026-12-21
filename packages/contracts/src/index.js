import { normalizeW3DActionEnvelope } from './actionProtocol.js';

export { evaluateComponentAddition } from './componentPolicy.js';
export { availableW3DComponentName, copyW3DComponent, remapW3DComponentEvents } from './w3dComponentCopy.js';
export { w3dComponentIdFields, w3dComponentNameFields, w3dComponentConfigReferences } from './w3dComponentReferences.js';
export { validateComponentMethodArguments } from './methodArguments.js';
export { AGENT_POINTER_ONLY_MESSAGE, filterAgentComponentCapability, isAgentTrustedPointerCall } from './agentCapabilitySafety.js';
export { createEditorActionDescriptions } from './actionDescriptions.js';
export {
    W3D_ACTION_PROTOCOL_VERSION,
    W3D_CONTRACT_VERSION,
    createW3DAction,
    createW3DActionResult,
    normalizeW3DActionEnvelope
} from './actionProtocol.js';
export { W3D_AI_PROTOCOL_VERSION, w3dAIProtocolDefaults } from './aiHost.js';
export * from './assetHost.js';
export * from './projectHost.js';
export * from './sceneRecipes.js';
export { vector3, scaleValue } from './w3dTransform.js';
export { w3dCameraDefaults, w3dOrthographicFrameSize } from './w3dCamera.js';
export { w3dBackgroundTransparent, w3dGradientDefaults, w3dSceneDefaults, w3dSceneStorageKey } from './w3dScene.js';

const ACTION_TYPE_ALIASES = {
    addComponent: 'add_component',
    removeComponent: 'remove_component',
    updateComponent: 'update_component',
    updateComponentConfig: 'update_component',
    selectComponent: 'select_component',
    deselectComponent: 'deselect_component',
    renameComponent: 'rename_component',
    duplicateComponent: 'duplicate_component',
    setComponentLock: 'set_component_lock',
    clearComponents: 'clear_components',
    clearScene: 'clear_components',
    updateComponentVariableBinding: 'update_component_variable_binding',
    removeComponentVariableBinding: 'remove_component_variable_binding',
    executeDataBinding: 'execute_data_binding',
    getComponentCapability: 'get_component_capability',
    toggleComponentVisibility: 'toggle_visibility',
    findComponentByName: 'find_component',
    findComponentsByType: 'find_components_by_type',
    listComponents: 'list_components',
    createModelingPrimitive: 'create_modeling_primitive',
    saveModelingAsset: 'save_modeling_asset',
    updateCameraPosition: 'update_camera',
    updateSceneConfig: 'update_scene_config',
    manageCameraViews: 'manage_camera_views',
    manageBuildingPoints: 'manage_building_points',
    updateBackground: 'update_background',
    toggleGrid: 'toggle_grid',
    updateRenderer: 'update_renderer',
    createVariable: 'create_variable',
    updateVariable: 'update_variable',
    getVariable: 'get_variable',
    listVariables: 'list_variables',
    setEditorMode: 'set_mode',
    togglePanel: 'toggle_panel',
    openPanel: 'open_panel',
    openAIAssistant: 'open_ai_assistant',
    openAssetLibrary: 'open_asset_library',
    openSceneAssetPicker: 'open_scene_asset_picker',
    openComponentAssetPicker: 'open_component_asset_picker',
    selectComponentAsset: 'select_component_asset',
    openComponentEditorSection: 'open_component_editor_section',
    openModelBakedLighting: 'open_model_baked_lighting',
    openManager: 'open_manager',
    bindDeviceExplodedViewModel: 'bind_device_exploded_view_model',
    waitComponentReady: 'wait_component_ready',
    setupDeviceExplodedViewWithModel: 'setup_device_exploded_view_with_model',
    callComponentMethod: 'call_component_method',
    updateDataBinding: 'update_data_binding',
    addEvent: 'add_event',
    updateEvent: 'update_event',
    removeEvent: 'remove_event',
    triggerComponentEvent: 'trigger_component_event',
    executeMultiple: 'execute_multiple',
    saveProject: 'save_project',
    exportProject: 'export_project',
    importProject: 'import_project',
    reloadProject: 'reload_project',
    previewProject: 'preview_project',
    closeEditor: 'close_editor',
    updateProjectSettings: 'update_project_settings',
    openReleaseCenter: 'open_release_center',
    openProjectSettings: 'open_project_settings',
    openSdkDocs: 'open_sdk_docs',
    getProjectInfo: 'get_project_info'
};

const EDITOR_ACTION_MAPPING = {
    // 组件操作
    add_component: 'addComponent',
    remove_component: 'removeComponent',
    update_component: 'updateComponentConfig',
    select_component: 'selectComponent',
    deselect_component: 'deselectComponent',
    rename_component: 'renameComponent',
    duplicate_component: 'duplicateComponent',
    set_component_lock: 'setComponentLock',
    clear_components: 'clearComponents',
    clear_scene: 'clearComponents',
    update_component_variable_binding: 'updateComponentVariableBinding',
    remove_component_variable_binding: 'removeComponentVariableBinding',
    execute_data_binding: 'executeDataBinding',
    get_component_capability: 'getComponentCapability',
    toggle_visibility: 'toggleComponentVisibility',
    find_component: 'findComponentByName',
    find_components_by_type: 'findComponentsByType',
    list_components: 'listComponents',
    create_modeling_primitive: 'createModelingPrimitive',
    save_modeling_asset: 'saveModelingAsset',

    // 场景操作
    update_camera: 'updateCameraPosition',
    update_scene_config: 'updateSceneConfig',
    manage_camera_views: 'manageCameraViews',
    manage_building_points: 'manageBuildingPoints',
    update_background: 'updateBackground',
    toggle_grid: 'toggleGrid',
    update_renderer: 'updateRenderer',

    // 变量操作
    create_variable: 'createVariable',
    update_variable: 'updateVariable',
    get_variable: 'getVariable',
    list_variables: 'listVariables',

    // 编辑器状态
    set_mode: 'setEditorMode',
    toggle_panel: 'togglePanel',
    open_panel: 'openPanel',
    open_ai_assistant: 'openAIAssistant',
    open_asset_library: 'openAssetLibrary',
    open_scene_asset_picker: 'openSceneAssetPicker',
    open_component_asset_picker: 'openComponentAssetPicker',
    select_component_asset: 'selectComponentAsset',
    open_component_editor_section: 'openComponentEditorSection',
    open_model_baked_lighting: 'openModelBakedLighting',
    open_manager: 'openManager',
    bind_device_exploded_view_model: 'bindDeviceExplodedViewModel',
    wait_component_ready: 'waitComponentReady',
    setup_device_exploded_view_with_model: 'setupDeviceExplodedViewWithModel',
    call_component_method: 'callComponentMethod',
    update_data_binding: 'updateDataBinding',
    add_event: 'addEvent',
    update_event: 'updateEvent',
    remove_event: 'removeEvent',
    trigger_component_event: 'triggerComponentEvent',
    execute_multiple: 'executeMultiple',

    // 历史记录
    undo: 'undo',
    redo: 'redo',

    // 项目操作
    save_project: 'saveProject',
    export_project: 'exportProject',
    import_project: 'importProject',
    reload_project: 'reloadProject',
    preview_project: 'previewProject',
    close_editor: 'closeEditor',
    update_project_settings: 'updateProjectSettings',
    open_release_center: 'openReleaseCenter',
    open_project_settings: 'openProjectSettings',
    open_sdk_docs: 'openSdkDocs',
    get_project_info: 'getProjectInfo'
};

const normalizeActionType = (type = '') => {
    const rawType = String(type || '').trim();
    return Object.hasOwn(ACTION_TYPE_ALIASES, rawType) ? ACTION_TYPE_ALIASES[rawType] : rawType;
};

const isPlainObject = (value) => (
    value !== null && typeof value === 'object' && !Array.isArray(value)
);

const pickComponentPayload = (params = {}) => (
    isPlainObject(params.component) ? params.component : params
);

const normalizeAddComponentParams = (params = {}) => {
    const component = pickComponentPayload(params);
    return {
        type: component.type || component.componentType || params.type || params.componentType || '',
        name: component.name || params.name || '',
        config: isPlainObject(component.config)
            ? component.config
            : (isPlainObject(params.config) ? params.config : {}),
        select: params.select !== undefined ? params.select : component.select,
        openProperties: params.openProperties !== undefined ? params.openProperties : component.openProperties
    };
};

const normalizeComponentIdParams = (params = {}) => {
    const component = pickComponentPayload(params);
    return {
        ...params,
        id: params.id || params.componentId || component.id || ''
    };
};

const normalizeUpdateComponentParams = (params = {}) => {
    const component = pickComponentPayload(params);
    const normalized = normalizeComponentIdParams(params);
    return {
        ...normalized,
        name: params.name || component.name,
        config: isPlainObject(params.config)
            ? params.config
            : (isPlainObject(component.config) ? component.config : {})
    };
};

const normalizeAIAction = (action) => {
    if (!action || typeof action !== 'object') return action;

    const envelope = normalizeW3DActionEnvelope(action);
    if (!envelope) return action;
    action = envelope;

    const type = normalizeActionType(action.type);
    const params = isPlainObject(action.params) ? { ...action.params } : {};
    if (isPlainObject(action.component) && !isPlainObject(params.component)) {
        params.component = action.component;
    }

    if (type === 'add_component') {
        return { ...action, type, params: normalizeAddComponentParams(params) };
    }
    if (type === 'update_component') {
        return { ...action, type, params: normalizeUpdateComponentParams(params) };
    }
    if (['remove_component', 'select_component', 'toggle_visibility'].includes(type)) {
        return { ...action, type, params: normalizeComponentIdParams(params) };
    }

    return { ...action, type, params };
};

const normalizeAIActions = (actions = []) => (
    Array.isArray(actions) ? actions.map(normalizeAIAction) : []
);

const CONFIRMABLE_ACTION_TYPES = new Set([
    'remove_component',
    'clear_scene',
    'clear_components',
    'add_event',
    'update_event',
    'remove_event',
    'update_data_binding',
    'update_component_variable_binding',
    'remove_component_variable_binding',
    'trigger_component_event',
    'select_component_asset',
    'execute_multiple',
    'import_project',
    'reload_project',
    'close_editor'
]);

const hasResourceReference = (value) => {
    if (!value || typeof value !== 'object') return false;
    return Object.entries(value).some(([key, nestedValue]) => {
        if (/^(url|uri|assetId|resourceId|modelUrl|imageUrl|hdrUrl)$/i.test(key)) {
            return nestedValue !== undefined && nestedValue !== null && nestedValue !== '';
        }
        return hasResourceReference(nestedValue);
    });
};

const requiresAgentActionConfirmation = (action = {}) => {
    if (CONFIRMABLE_ACTION_TYPES.has(action.type)) return true;
    if (action.type === 'update_component' && hasResourceReference(action.params?.config)) {
        return true;
    }
    if (action.type === 'update_scene_config' && hasResourceReference(action.params?.config)) {
        return true;
    }
    if (action.type === 'call_component_method') {
        return /^(reset|clear|remove|delete|dispose)/i.test(
            String(action.params?.methodName || action.params?.method || '').trim()
        );
    }
    if (action.type === 'manage_camera_views') {
        return String(action.params?.operation || '').trim().toLowerCase() === 'remove';
    }
    if (action.type === 'manage_building_points') {
        return ['remove', 'replace', 'set_coordinate_system'].includes(
            String(action.params?.operation || '').trim().toLowerCase()
        );
    }
    return false;
};


Object.freeze(ACTION_TYPE_ALIASES);
Object.freeze(EDITOR_ACTION_MAPPING);

export { compileSceneRecipe, mergeSceneRecipe } from './sceneRecipes.js';
export { buildW3DRuntimeEventPayload, buildW3DComponentRuntimeEventPayload, toPlainRuntimeValue } from './runtime-events/payload.js';
export { getW3DEventContractDefinitions } from './runtime-events/contracts.js';

/** 仅解析已登记的协议动作，不能回退到运行时服务的任意属性。 */
const resolveW3DActionMethod = (type) => {
    const normalized = normalizeActionType(type);
    return Object.hasOwn(EDITOR_ACTION_MAPPING, normalized) ? EDITOR_ACTION_MAPPING[normalized] : undefined;
};

export {
    EDITOR_ACTION_MAPPING,
    normalizeAIAction,
    normalizeAIActions,
    normalizeActionType,
    requiresAgentActionConfirmation,
    resolveW3DActionMethod
};
