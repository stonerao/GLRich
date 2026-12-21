import { executeW3DAction, executeW3DActionBatch, type W3DActionHandler, type W3DActionHandlers, type W3DActionResult, type W3DActionType } from '@w3d/agent';
import { AGENT_POINTER_ONLY_MESSAGE, filterAgentComponentCapability, isAgentTrustedPointerCall, normalizeW3DActionEnvelope, type AssetHost } from '@w3d/contracts';
import { asRecord, authorVariables, type Config, type W3DCommand, type W3DSession } from '../../core/index.js';
import { getComponentCapability, listLibraryComponents } from '../../core/catalog.js';
import type { W3DEditorHandle } from '../../ui/Editor.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { assetLibraryRequest, editorPanelRequest, type EditorUICommand } from '../interface.js';
import { selectComponentAsset } from '../assets.js';
import { findW3DComponent, normalizeW3DConfigPatch, w3dAuthorCommands, w3dAuthorTools } from './commands.js';
import { executeCameraViewCommand } from './camera.js';
import { executeBuildingPointCommand } from './points.js';
import { prepareDeviceSetup } from './device.js';

type Ports = Pick<W3DEditorHandle, 'executeUICommand' | 'openPanel' | 'openAssetLibrary' | 'openSceneAssetPicker' | 'openComponentAssetPicker' | 'closeComponentAssetPicker' | 'getLoadedAssets' | 'openComponentEditorSection' | 'openModelBakedLighting' | 'openManager' | 'waitComponentReady' | 'callComponentMethod' | 'executeComponentCommand' | 'executeVariableCommand' | 'importProject' | 'getSerializedProjectData' | 'save'> & { togglePanel(params: Config): void };
export interface W3DActionBatchOptions { continueOnError?: boolean }
export function createW3DActionPort({ session, projectId, assetHost, current, runtime, ports }: { session: W3DSession; projectId: string; assetHost?: AssetHost; current(): boolean; runtime(): W3DRuntime | null; ports(): Ports }) {
    const handlers: Partial<Record<W3DActionType, W3DActionHandler>> = {};
    const target = (input: Config) => findW3DComponent(session, input, true);
    const author = (commands: W3DCommand[], data?: unknown): W3DActionResult => ({ success: true, changed: session.executeMany(commands), data, persisted: false });
    const ui = (invoke: () => void, data?: unknown): W3DActionResult => { invoke(); return { success: true, data, awaitingInput: true }; };
    for (const tool of w3dAuthorTools.filter(tool => !['w3d.select_component_asset', 'w3d.setup_device_exploded_view_with_model'].includes(tool))) {
        handlers[tool.slice(4) as W3DActionType] = input => {
            const component = tool === 'w3d.add_event' || tool === 'w3d.update_event' ? target(input) : null;
            const instance = component ? runtime()?.getScene()?.componentManager.getAll().find(item => item.config.id === component.id) as { getMeshCount?: () => number } | undefined : undefined;
            const before = session.getSnapshot(), prepared = w3dAuthorCommands(session, tool, input, instance?.getMeshCount?.() || 0);
            const result = author(prepared.commands, { componentId: prepared.componentId, ...prepared.result });
            if (prepared.select === false) session.select(before.selection);
            if (prepared.openProperties && prepared.componentId) ports().openComponentEditorSection({ componentId: prepared.componentId, section: prepared.openSection || 'properties' });
            return result;
        };
    }
    Object.assign(handlers, {
        manage_camera_views: (input: Config) => executeCameraViewCommand(session, input, runtime()),
        manage_building_points: (input: Config) => executeBuildingPointCommand(session, input),
        trigger_component_event: async (input: Config) => {
            const owner = runtime(), component = target(input), type = String(input.eventType || input.typeOfEvent || input.event || '').trim();
            if (!owner?.getScene()) throw new Error('场景尚未就绪');
            if (!type) throw new Error('缺少事件类型');
            return { ...await owner.getActions().triggerConfigured(component.id, type, { ...(Array.isArray(input.args) ? { args: input.args } : {}), payload: input.payload, mode: String(input.mode || 'synthetic') }), runtimeEffect: true, persisted: false };
        },
        setup_device_exploded_view_with_model: async (input: Config) => {
            if (!assetHost) throw new Error('当前宿主没有资源搜索能力');
            const before = session.getSnapshot().document, prepared = await prepareDeviceSetup(session, projectId, input, assetHost, new AbortController().signal);
            if (!current() || session.getSnapshot().document !== before) throw new Error('资源操作所属场景已变化');
            const result = author(prepared.commands, prepared.result), document = session.getSnapshot().document, signal = new AbortController().signal;
            try {
                const timeoutMs = typeof input.timeoutMs === 'number' ? input.timeoutMs : undefined;
                await ports().waitComponentReady({ componentId: prepared.modelLoaderId!, state: 'modelLoaded', timeoutMs }, signal);
                if (!current() || session.getSnapshot().document !== document) throw new Error('组合动作所属场景已变化');
                await ports().waitComponentReady({ componentId: prepared.startDeviceId!, timeoutMs }, signal);
                if (!current() || session.getSnapshot().document !== document) throw new Error('组合动作所属场景已变化');
                const started = await ports().callComponentMethod({ componentId: prepared.startDeviceId!, methodName: 'start' }, signal);
                if (!started.targetCurrent || !current()) throw new Error('设备分解实例已变化');
                const summary = await ports().callComponentMethod({ componentId: prepared.startDeviceId!, methodName: 'getNodeSummary' }, signal);
                if (!summary.targetCurrent || !current() || session.getSnapshot().document !== document) throw new Error('设备分解实例已变化');
                if (!Array.isArray(summary.data) || !summary.data.length) throw new Error('没有可分解节点，请检查关联模型或分解层级');
                ports().openComponentEditorSection({ componentId: prepared.componentId, section: prepared.openSection });
                return { ...result, completed: true, runtimeEffect: true, nodeCount: summary.data.length };
            } catch (reason) { return { ...result, success: false, completed: false, runtimeError: reason instanceof Error ? reason.message : String(reason), message: '组合组件已创建到草稿，运行操作尚未完成，请核对场景后继续' }; }
        },
        select_component: (input: Config) => { const component = target(input); session.select(component.id); if (input.openProperties === true) ports().openComponentEditorSection({ componentId: component.id }); return { success: true, data: { componentId: component.id } }; },
        deselect_component: () => { session.select(null); return { success: true }; },
        find_component: (input: Config) => ({ success: true, data: target(input) }),
        find_components_by_type: (input: Config) => ({ success: true, data: session.getSnapshot().document.components.filter(component => component.type === input.type) }),
        list_components: () => ({ success: true, data: session.getSnapshot().document.components }),
        remove_component: (input: Config) => author([{ type: 'remove_component', id: target(input).id }]),
        duplicate_component: (input: Config) => author([{ type: 'duplicate_component', id: target(input).id }]),
        rename_component: (input: Config) => author([{ type: 'update_component_state', id: target(input).id, patch: { name: String(input.newName ?? input.name ?? '') } }]),
        set_component_lock: (input: Config) => author([{ type: 'update_component_state', id: target(input).id, patch: { locked: input.locked === true } }]),
        clear_components: () => author([{ type: 'clear_components' }]),
        clear_scene: () => author([{ type: 'clear_components' }]),
        remove_event: (input: Config) => { const component = target(input), events = (Array.isArray(component.events) ? component.events : []).map(asRecord), id = String(input.eventId || input.idOfEvent || ''); if (!events.some(event => event.id === id)) throw new Error('目标事件已不存在'); return author([{ type: 'update_component_events', id: component.id, expectedEvents: component.events, events: events.filter(event => event.id !== id) }]); },
        execute_multiple: (input: Config) => batch(Array.isArray(input.actions) ? input.actions : [], { continueOnError: input.continueOnError === true }),
        update_scene_config: (input: Config) => author([{ type: 'update_scene', config: normalizeW3DConfigPatch(asRecord(input.config)) }]),
        update_component_variable_binding: (input: Config) => {
            const name = String(input.variableName || input.variable || input.name || '').trim();
            if (!name) throw new Error('缺少变量名');
            return author([{ type: 'update_component_binding', id: target(input).id, property: String(input.property || input.propertyKey || input.key || '').trim(), name }]);
        },
        remove_component_variable_binding: (input: Config) => {
            const component = target(input), property = String(input.property || input.propertyKey || input.key || '').trim();
            if (!Object.hasOwn(asRecord(component.variableBindings), property)) throw new Error('变量绑定不存在：' + property);
            return author([{ type: 'update_component_binding', id: component.id, property, name: null }]);
        },
        execute_data_binding: (input: Config) => ports().executeComponentCommand({ componentId: target(input).id, method: 'requestData', args: [input] }) as Promise<W3DActionResult>,
        get_component_capability: (input: Config) => ({ success: true, data: filterAgentComponentCapability(input.type ? getComponentCapability(String(input.type), session.getSnapshot().document.components) : listLibraryComponents(session.getSnapshot().document.components).filter(item => (!input.query || [item.type, item.displayName, item.description].some(value => value.toLowerCase().includes(String(input.query).toLowerCase()))) && (!input.category || item.category === input.category))) }),
        create_variable: (input: Config) => { if (authorVariables(session.getSnapshot().document).some(item => item.name === input.name)) throw new Error('变量名称已存在'); return author([{ type: 'upsert_variable', variable: { ...input, type: input.type || 'string' } }]); },
        update_variable: (input: Config) => ports().executeVariableCommand(input) as W3DActionResult,
        get_variable: (input: Config) => { const variable = runtime()?.variables.get({ scope: 'project', name: String(input.name || '') }); if (!variable) throw new Error('变量不存在'); return { success: true, data: { name: input.name, value: variable.value } }; },
        list_variables: () => ({ success: true, data: runtime()?.variables.list('project') || session.availableVariables() }),
        undo: () => { session.undo(); return { success: true, persisted: false }; },
        redo: () => { session.redo(); return { success: true, persisted: false }; },
        get_project_info: () => ({ success: true, data: { name: session.getSnapshot().document.name, componentCount: session.getSnapshot().document.components.length, revision: session.getSnapshot().revision, dirty: session.getSnapshot().dirty } }),
        open_panel: (input: Config) => ui(() => ports().openPanel(editorPanelRequest(input))),
        open_asset_library: (input: Config) => ui(() => ports().openAssetLibrary(assetLibraryRequest(input))),
        open_manager: (input: Config) => ui(() => ports().openManager({ manager: String(input.manager || '') })),
        open_scene_asset_picker: (input: Config) => ui(() => ports().openSceneAssetPicker({ category: String(input.category || 'hdr'), scope: String(input.scope || 'project'), keyword: String(input.keyword || '') })),
        open_component_asset_picker: (input: Config) => ui(() => ports().openComponentAssetPicker({ componentId: target(input).id, field: String(input.field || 'url'), category: String(input.category || 'model'), scope: String(input.scope || 'public'), keyword: String(input.keyword || '') })),
        open_component_editor_section: (input: Config) => ui(() => ports().openComponentEditorSection({ componentId: target(input).id, section: String(input.section || 'properties') })),
        open_model_baked_lighting: (input: Config) => ui(() => ports().openModelBakedLighting({ componentId: target(input).id })),
        wait_component_ready: async (input: Config) => ({ success: true, data: await ports().waitComponentReady({ componentId: target(input).id, state: typeof input.state === 'string' ? input.state : undefined, timeoutMs: typeof input.timeoutMs === 'number' ? input.timeoutMs : undefined }, new AbortController().signal) }),
        call_component_method: async (input: Config) => {
            if (isAgentTrustedPointerCall('call_component_method', input)) throw new Error(AGENT_POINTER_ONLY_MESSAGE);
            return { success: true, ...await ports().callComponentMethod({ ...input, componentId: target(input).id }, new AbortController().signal), runtimeEffect: true, persisted: false };
        },
        toggle_panel: (input: Config) => ui(() => ports().togglePanel(input)),
        set_mode: async (input: Config) => {
            if (input.mode === 'preview') return { success: true, ...await ports().executeUICommand({ type: 'preview_project' }) };
            if (input.mode === 'edit') return { success: true };
            throw new Error('无效的编辑器模式');
        },
        update_project_settings: async (input: Config) => ({ success: true, ...await ports().executeUICommand({ type: 'apply_project_settings', params: { settings: asRecord(input.settings || input.config || input) } }), persisted: false }),
        import_project: (input: Config) => { const data = input.projectData ?? input.data ?? input.json; if (data === undefined) return ports().executeUICommand({ type: 'import_project' }).then(value => ({ success: true, ...value })); return { success: true, applied: ports().importProject(typeof data === 'string' ? data : JSON.stringify(data)), persisted: false }; },
        save_project: async () => { await ports().save(); return { success: true, persisted: true, data: { revision: session.getSnapshot().revision, hasNewChanges: session.getSnapshot().dirty } }; },
        select_component_asset: async (input: Config) => {
            if (!assetHost) throw new Error('当前宿主没有资源搜索能力');
            const before = session.getSnapshot().document, component = target(input), port = ports();
            const asset = await selectComponentAsset(before, component.id, projectId, input, assetHost, new AbortController().signal, () => current() && session.getSnapshot().document === before, { source: port.getLoadedAssets(), prepare: port.openComponentAssetPicker });
            if (!current() || session.getSnapshot().document !== before) throw new Error('资源操作所属场景已变化');
            const result = author([asset.command], { componentId: component.id, asset: asset.asset, source: asset.source }); port.closeComponentAssetPicker(); return result;
        }
    } satisfies W3DActionHandlers);
    for (const type of ['export_project', 'reload_project', 'preview_project', 'close_editor', 'open_release_center', 'open_project_settings', 'open_sdk_docs', 'open_ai_assistant'] as const) handlers[type] = async () => ({ success: true, ...await ports().executeUICommand({ type } as EditorUICommand) });
    const guarded = Object.fromEntries(Object.entries(handlers).map(([type, handler]) => [type, (input: Config) => { if (!current()) throw new Error('动作所属编辑器实例已变化或已卸载'); return handler!(input); }])) as W3DActionHandlers;
    const single = (action: unknown): Promise<W3DActionResult> => {
        const envelope = normalizeW3DActionEnvelope(action);
        if (!current()) return Promise.resolve({ success: false, stale: true, message: '动作所属编辑器实例已变化或已卸载' });
        if (envelope?.projectId && envelope.projectId !== projectId) return Promise.resolve({ success: false, errorCode: 'PROJECT_MISMATCH', message: '动作目标项目与当前宿主不一致' });
        // 缓存重放同样要核对结果返回时的实例归属。
        return executeW3DAction(action, guarded).then(result => current() ? result : { ...result, success: false, stale: true, targetCurrent: false, message: '动作所属编辑器已变化，请核对原实例的执行结果' });
    };
    const batch = (actions: readonly unknown[], options: W3DActionBatchOptions = {}) => executeW3DActionBatch(actions, single, { ...options, isCurrent: current });
    return { single, batch, availableActions: Object.keys(handlers) };
}
