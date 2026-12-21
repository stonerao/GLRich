import { extractComponentMethodDefinitions } from '@w3d/components/extractComponentMethodDefinitions';
import { normalizeComponentMethodDefinitions } from '@w3d/components/normalizeComponentMethodDefinitions';
import { getEditorComponentMethods } from '@w3d/components/getEditorComponentMethods';
import { createComponentMetadata } from '@w3d/components/catalog';
import { asRecord, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { componentMethodRequest, serializeComponentMethodResult } from '../methods.js';

type Scene = NonNullable<ReturnType<W3DRuntime['getScene']>>;
type Instance = ReturnType<Scene['componentManager']['getAll']>[number];
export interface RuntimeComponentCommand { action?: string; componentId?: string; componentName?: string; componentType?: string; method?: string; args?: unknown[]; requestId?: string; strictComponentMatch?: boolean }
export interface RuntimeDocumentSource { getSnapshot(): { document: W3DProject } }
function entries(scene: Scene): [string, Instance][] { return [...scene.componentManager.components] as [string, Instance][]; }
function componentType(scene: Scene, instance: Instance, component?: W3DComponent) {
    if (component) return component.type;
    const types = [...scene.componentManager.registry].filter(([, constructor]) => constructor === instance.constructor);
    return types.length === 1 ? String(types[0][0]) : '';
}
function authored(session: RuntimeDocumentSource, name: string, instance: Instance) {
    const config = asRecord(instance.config);
    return session.getSnapshot().document.components.find(component => component.id === config.id || component.id === name || component.name === name || component.name === config.name);
}
function canInvoke(instance: Instance, method: string) {
    const target = asRecord(instance);
    return typeof target[method] === 'function' || method === 'setVisible' && (typeof target.show === 'function' || typeof target.hide === 'function' || 'visible' in target) || method === 'toggle' && typeof target.show === 'function' && typeof target.hide === 'function';
}
async function invoke(instance: Instance, method: string, args: unknown[]) {
    const target = asRecord(instance), callable = target[method];
    if (typeof callable === 'function') return await Reflect.apply(callable, instance, args) as unknown;
    const visible = method === 'setVisible' ? args[0] !== false : target.visible === false;
    const fallback = target[visible ? 'show' : 'hide'];
    if (typeof fallback === 'function') return await Reflect.apply(fallback, instance, method === 'setVisible' ? args.slice(1) : args) as unknown;
    target.visible = visible;
}
async function executeData(session: RuntimeDocumentSource, runtime: W3DRuntime, method: string, id: string, name: string, type: string, args: unknown[]) {
    const components = session.getSnapshot().document.components.filter(component => !type || component.type === type);
    const matching = (value: string) => components.filter(component => [component.id, component.name, component.config.id, component.config.name].includes(value));
    const exactId = id ? components.filter(component => [component.id, component.config.id].includes(id)) : [];
    const byId = exactId.length ? exactId : id ? matching(id) : [], byName = name ? matching(name) : [];
    const selectedComponents = byId.length ? byId : name ? byName : id ? [] : components;
    if (selectedComponents.length > 1) return { success: false, reason: 'component_reference_ambiguous', componentId: id, componentName: name, componentType: type, method, candidates: selectedComponents.map(component => ({ componentId: component.id, componentName: component.name, componentType: component.type })) };
    const component = selectedComponents[0];
    if (!component) return { success: false, reason: 'component_not_found', componentId: id, componentType: type, method };
    const first = args[0], options = asRecord(first), value = Array.isArray(first) || typeof first === 'string' ? first : options.sourceId;
    const selected = Array.isArray(value) ? value.map(item => String(item || '').trim()).filter(Boolean) : typeof value === 'string' && value.trim() ? [value.trim()] : [];
    const data = runtime.getDataBinding(), sourceIds = selected.length ? selected : data.getSnapshot().filter(source => source.componentId === component.id).map(source => source.sourceId);
    if (!sourceIds.length) return { success: false, reason: 'data_source_not_found', componentId: component.id, componentType: component.type, method, sourceIds };
    const baseUrl = typeof options.apiBaseUrl === 'string' ? options.apiBaseUrl : undefined;
    const results = await Promise.allSettled(sourceIds.map(sourceId => data.execute(component.id, sourceId, baseUrl)));
    const states = results.map((result, index) => result.status === 'fulfilled' ? result.value : { sourceId: sourceIds[index], status: 'error', error: result.reason instanceof Error ? result.reason.message : String(result.reason) });
    const success = states.every(state => !['error', 'source-error', 'disconnected'].includes(state.status)), pending = states.some(state => ['loading', 'applying', 'connecting', 'source-loading', 'source-waiting'].includes(state.status));
    return { success, pending, reason: success ? undefined : 'data_request_failed', componentId: component.id, componentType: component.type, method, sourceIds, states, runtimeEffect: true, persisted: false };
}
export async function executeRuntimeComponentCommand(session: RuntimeDocumentSource, current: () => W3DRuntime | null, input: RuntimeComponentCommand = {}, signal?: AbortSignal): Promise<Config> {
    const command = asRecord(input), alias = typeof command.action === 'string' && !command.method;
    const method = alias ? command.action === 'reset' ? 'reset' : 'start' : typeof command.method === 'string' ? command.method.trim() : '';
    const id = typeof command.componentId === 'string' ? command.componentId : '', name = typeof command.componentName === 'string' ? command.componentName : '', type = alias ? 'ExplodedView' : typeof command.componentType === 'string' ? command.componentType : '', args = Array.isArray(command.args) ? command.args : [];
    const request = typeof command.requestId === 'string' ? { requestId: command.requestId } : {};
    if (!method) return { success: false, reason: 'invalid_command', ...request };
    const runtime = current(), scene = runtime?.getScene();
    if (!runtime || !scene) return { success: false, reason: 'scene_not_initialized', componentId: id, componentType: type, method, ...request };
    try {
        signal?.throwIfAborted();
        if (method === 'requestData' || method === 'executeDataBinding') return { ...await executeData(session, runtime, method, id, name, type, args), targetCurrent: current() === runtime && runtime.getScene() === scene, ...request };
        const available = entries(scene).filter(([, instance]) => canInvoke(instance, method));
        const matching = (value: string) => available.filter(([key, instance]) => [key, instance.name, asRecord(instance.config).id, asRecord(instance.config).name, String(instance.id)].includes(value));
        const exactId = id ? available.filter(([, instance]) => [asRecord(instance.config).id, String(instance.id)].includes(id)) : [];
        const byId = exactId.length ? exactId : id ? matching(id) : [], byName = name ? matching(name) : [];
        const candidates = byId.length ? byId : name ? byName : id ? [] : available;
        const typed = candidates.filter(([key, instance]) => !type || componentType(scene, instance, authored(session, key, instance)) === type);
        const eligible = typed.length ? typed : id || name ? candidates : [];
        if (eligible.length > 1) return { success: false, reason: 'component_reference_ambiguous', componentId: id, componentName: name, componentType: type, method, candidates: eligible.map(([key, instance]) => ({ componentId: asRecord(instance.config).id || key, componentName: instance.name || key, componentType: componentType(scene, instance, authored(session, key, instance)) })), ...request };
        const editorTarget = session.getSnapshot().document.components.flatMap(component => (!type || component.type === type) && (!id || component.id === id) && (!name || [component.name, component.config.name].includes(name)) ? eligible.filter(([, instance]) => asRecord(instance.config).id === component.id) : [])[0];
        const target = editorTarget || eligible[0];
        if (!target) return { success: false, reason: 'component_or_method_not_found', componentId: id, componentName: name, componentType: type, method, ...request };
        const [key, instance] = target, component = authored(session, key, instance), actualType = componentType(scene, instance, component);
        if (createComponentMetadata(actualType)?.methods?.some(definition => definition.name === method)) componentMethodRequest({ type: actualType }, { method, args });
        const result = await invoke(instance, method, args);
        if (actualType === 'ExplodedView' && method === 'start' && asRecord(instance).currentState !== 'exploded') return { success: false, reason: 'component_not_ready', componentId: component?.id || key, componentType: actualType, method, message: '楼层爆炸图没有可操作楼层，请先加载并配置模型', completed: false, persisted: false, ...request };
        return { success: true, componentId: component?.id || key, componentType: actualType, method, completed: true, runtimeEffect: true, persisted: false, targetCurrent: current() === runtime && scene.componentManager.getAll().includes(instance), ...serializeComponentMethodResult(result), ...request };
    } catch (reason) { return { success: false, reason: 'component_command_failed', componentId: id, componentName: name, componentType: type, method, message: reason instanceof Error ? reason.message : String(reason), ...request }; }
}
export function listRuntimeComponents(session: RuntimeDocumentSource, runtime: W3DRuntime | null): Config {
    const scene = runtime?.getScene();
    if (!scene) return { success: false, reason: 'scene_not_initialized', components: [] };
    const components = entries(scene).map(([name, instance]) => {
        const component = authored(session, name, instance), config = asRecord(instance.config), type = componentType(scene, instance, component), target = asRecord(instance);
        const metadata = createComponentMetadata(type), configured = metadata?.methods || [];
        const existingDefinitions = configured.length ? normalizeComponentMethodDefinitions(configured) : extractComponentMethodDefinitions(instance.constructor);
        const methodDefinitions = normalizeComponentMethodDefinitions([...getEditorComponentMethods(instance.constructor, metadata || {}), ...existingDefinitions]);
        const sources = asRecord(component?.dataBinding).sources;
        const dataSources = (Array.isArray(sources) ? sources.map(asRecord) : []).map(source => ({ id: String(source.id || ''), name: String(source.name || source.id || ''), mode: String(source.mode || 'http'), runOnLoad: source.runOnLoad === true, startupDelaySeconds: Math.max(0, Number(source.startupDelaySeconds || 0)) })).filter(source => source.id);
        let modelStructureTree: unknown[] = [], meshCount = 0, meshNames: string[] = [];
        if (type === 'ModelLoader') {
            try {
                const tree: unknown = typeof target.getModelStructureTree === 'function' ? target.getModelStructureTree() : [];
                modelStructureTree = Array.isArray(tree) ? tree : [];
            } catch { modelStructureTree = []; }
            try {
                const allMeshes: unknown = typeof target.getAllMeshes === 'function' ? target.getAllMeshes() : [];
                meshCount = Number(typeof target.getMeshCount === 'function' ? target.getMeshCount() : Array.isArray(allMeshes) ? allMeshes.length : 0) || 0;
                const meshes: unknown = typeof target.getMeshNames === 'function' ? target.getMeshNames() : typeof target.getAllMeshes === 'function' ? target.getAllMeshes() : [];
                meshNames = [...new Set((Array.isArray(meshes) ? meshes : []).map(mesh => typeof mesh === 'string' ? mesh : String(asRecord(mesh).name || '')).filter(Boolean))];
            } catch { meshNames = []; }
        }
        const modelLoaderId = type === 'ModelEffect' ? String(config.modelLoaderId || config.selectedLoaderId || config.targetLoaderId || component?.config.modelLoaderId || component?.config.selectedLoaderId || component?.config.targetLoaderId || '').trim() : '';
        return { name, id: instance.id, configId: config.id || component?.id || '', configName: config.name || component?.name || '', type, className: instance.constructor.name, methods: methodDefinitions.map(definition => definition.name), methodDefinitions, dataSources, modelStructureTree, meshCount, meshNames, modelLoaderId, isMounted: Boolean(instance.isMounted) };
    });
    return { success: true, components };
}
