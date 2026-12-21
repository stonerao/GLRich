import { Scene, getModelHitIdentity, type Component } from '@w3d/engine';
import { componentReadiness } from '@w3d/components/componentReadiness';
import { AxesHelper, Box3, Fog, GridHelper, Vector3, type Object3D } from 'three';
import { asRecord, mergeConfig, type CanvasSubSelection, type Config, type W3DComponent, type W3DProject } from '../core/index.js';
import { componentLoaders } from './loaders.js';
import { createBackground } from './background.js';
import { rendererOptions, sceneDefaults, sceneOptions } from './options.js';
import { createLighting } from './lighting.js';
import { createSceneVariables } from './variables.js';
import { createProtocolRuntime } from './data/protocols.js';
import type { VariableRuntime } from '@w3d/variables';
import { bindRuntimeEvents } from './events.js';
import { createSceneActions } from './actions.js';
import { loadIndustrialRuntimeInstaller } from './industrial.js';
import { projectComponentReferences } from '../core/references.js';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { CameraTour } from '@w3d/components/CameraTour';
import { createModelGovernance } from './governance/models.js';
import { ModelMeasurements } from './governance/measurements.js';
import { createManifestStreaming, type StreamResourceState } from './governance/streaming/controller.js';
import { createManifestResourceLoader, manifestResourceComponent } from './governance/streaming/resources.js';
import { createUnmanagedVisibility } from './unmanaged-visibility.js';
import { componentStreamKey, createSceneChunkProjection, isStreamedModel } from './governance/streaming/projection.js';
import { createManifestSourceRuntime } from './governance/manifest/runtime.js';
import { createBimRuntime } from './bim.js';
import { createAlarmRuntime } from './alarms/runtime.js';
import { createComponentDataRuntime } from './data/binding/runtime.js';
import { componentBindingMethods, invokeBindingMethods } from './data/binding/methods.js';
import { createAlarmSources } from './data/alarms.js';
import type { DataSourceOptions } from './data/request.js';
import { createAlarmEffects } from './alarms/effects.js';
import type { TrafficRoadsideDeviceManager } from '@w3d/components/TrafficRoadsideDeviceManager';
import type { PointTypeMarkerManager } from '@w3d/components/PointTypeMarkerManager';
import { createTrafficTransform, type TrafficTransform, type TrafficTransformMode } from './traffic.js';
import { componentTransformRoot, createComponentTransform, transformableTypes, type ComponentTransform, type ComponentTransformMode } from './transform.js';
import { canvasRaycast, describeCanvasHit, hitSubSelection, type CanvasIntersection, type CanvasPick } from './canvas/picking.js';
import { createCanvasSelection } from './canvas/selection.js';
import { canvasDiagnostics } from './canvas/diagnostics.js';
import { createRuntimeDiagnostics } from './diagnostics.js';
import { createTrendRuntime } from './trend/runtime.js';

function visibleHit(object: Object3D | null): boolean { while (object) { if (!object.visible || object.userData.__editorIgnoreRaycast || object.userData.w3dManifestPickable === false) return false; object = object.parent; } return true; }

function cameraSignature(camera: Config): string {
    // OrbitControls 的微小浮点漂移不能把单击拾取变成作者操作。
    return JSON.stringify(camera, (_key, value: unknown) => typeof value === 'number' ? Math.round(value * 1e10) / 1e10 : value);
}

export interface W3DRuntimeOptions extends DataSourceOptions {
    industrialMode?: 'remote' | 'sandbox';
    readOnly?: boolean;
    alarmEvaluationEnabled?: boolean;
    onSelect?: (id: string | null) => void;
    onCanvasSelect?: (selection: CanvasSubSelection | null) => void;
    onTrafficSelect?: (componentId: string, deviceId: string) => void;
    onTrafficTransform?: (value: TrafficTransform) => void;
    onComponentTransform?: (value: ComponentTransform) => void;
    onTransformError?: (message: string) => void;
    onCameraChange?: (camera: Config) => void;
    onError?: (message: string) => void;
    onEventError?: (message: string) => void;
    assetUrlResolver?: unknown;
    dracoDecoderPath?: string;
    sharedVariables?: VariableRuntime;
    eventsEnabled?: boolean;
    modelCacheEnabled?: boolean;
    onRuntimeEvent?: (payload: Config) => void;
    onRuntimeEventSample?: (payload: Config) => void;
    visibilityFilter?: (component: W3DComponent) => boolean;
}
export function mountW3DScene(container: HTMLElement, initial: W3DProject, options: W3DRuntimeOptions = {}) {
    const diagnostics = createRuntimeDiagnostics(), dataOptions = { ...options, requestLog: diagnostics.appendRequest };
    const scene = new Scene(container, { ...sceneOptions(initial.scene, options.readOnly === true && options.modelCacheEnabled === true), editMode: options.readOnly !== true, assetUrlResolver: options.assetUrlResolver,
        dracoDecoderPath: options.dracoDecoderPath || initial.scene.dracoDecoderPath });
    scene.getRuntimeService('readiness').setProbe(componentReadiness);
    const background = createBackground(scene);
    const lighting = createLighting(scene);
    const instances = new Map<string, { document: W3DComponent; instance: Component }>();
    const owners = new WeakMap<Object3D, string>();
    const appliedVisibility = new WeakMap<Component, boolean>();
    const previewVisibility = new Map<string, boolean>();
    const registered = new Set(['HDRLoader']);
    let desired = initial;
    let activeSync: { controller: AbortController; loaded: boolean; retrying: boolean; superseded: boolean } | null = null;
    let synchronized: W3DProject | null = null, firstReady = false;
    let previousScene: Config | null = null;
    let previousSceneInput: Config | null = null;
    let industrialKey = '';
    let disposed = false;
    let disposal: Promise<void> | undefined;
    let timeoutFailure: unknown = null;
    let eventsEnabled = options.eventsEnabled ?? options.readOnly === true;
    let eventSamplingEnabled = false;
    let visibilityFilter = options.visibilityFilter;
    const abort = new AbortController();
    const readiness = scene.getRuntimeService('readiness');
    let selectedComponent: string | null = null, visibleInStream = (_id: string) => true, resourceInStream: (id: string) => StreamResourceState | undefined = () => undefined;
    const manifestSource = createManifestSourceRuntime({ project: () => desired });
    let projection: { project: W3DProject; components: W3DComponent[] } | null = null;
    const projectComponents = (project: W3DProject) => project.components.map(component => projectComponentReferences(alarmEffects.project(componentData.project(variables.project(component))), project.components));
    const runtimeComponents = () => projection?.project === desired ? projection.components : projectComponents(desired);
    const authorVisible = (component: W3DComponent) => (options.readOnly
        ? previewVisibility.get(component.id) ?? component.previewVisible !== false
        : component.visible !== false) && (!visibilityFilter || visibilityFilter(component));
    const governance = createModelGovernance(scene, () => ({ ...desired, components: runtimeComponents() }), {
        readOnly: options.readOnly,
        filter: component => visibleInStream(component.id) && (!visibilityFilter || visibilityFilter(component)),
        streaming: id => resourceInStream(id),
        releasing: id => { const entry = instances.get(id); return Boolean(entry && manifestResources.isReleasing(entry.instance)); }
    });
    const chunkProjection = createSceneChunkProjection({ project: manifestSource.project, components: runtimeComponents, instance: id => instances.get(id)?.instance, selected: () => selectedComponent });
    const manifestResources = createManifestResourceLoader(scene, type => register(type), {
        lookup: component => { const entry = instances.get(component.id); return entry?.document.name === component.name ? entry.instance : undefined; },
        current: id => runtimeComponents().find(component => component.id === id), managed: isStreamedModel,
        attached(component, instance) { instances.set(component.id, { document: component, instance }); owners.set(instance, component.id); owners.set(instance.componentScene, component.id); runtimeEvents.sync(); runtimeActions.sync(); bim.sync(); },
        releasing(component, instance) { if (instances.get(component.id)?.instance === instance) return runtimeActions.release(component.id); },
        detached(component, instance) {
            if (instances.get(component.id)?.instance === instance) instances.delete(component.id);
            runtimeEvents.sync(); runtimeActions.sync(); bim.sync();
            const next = desired.components.find(item => item.id === component.id);
            if (!disposed && !activeSync && next && !isStreamedModel(next)) queueMicrotask(() => { if (!disposed) void update(desired); });
        }
    }, handle => bim.suspendModel(handle.resource.runtimeKey), authorVisible);
    const runtimeEntries = () => [
        ...[...instances.values()].map(entry => ({ ...entry, key: componentStreamKey(entry.document.id), source: 'component' as const, target: { source: 'component' as const, id: entry.document.id }, chunkKey: '', pickable: true, binding: entry.document.config.bimBinding })),
        ...manifestResources.entries().filter(handle => !handle.resource.component).map(handle => ({ instance: handle.instance, key: handle.resource.runtimeKey, source: 'manifest' as const, target: { source: 'manifest' as const, chunkKey: handle.resource.organization.chunk, resourceId: handle.resource.id }, chunkKey: handle.resource.organization.chunk, pickable: handle.resource.pickable, binding: handle.resource.bimBinding, document: manifestResourceComponent(handle.resource) }))
    ];
    const createUnmanaged = () => createUnmanagedVisibility(scene, {
        filter: () => visibilityFilter,
        ownership: () => ({ instances: new Set([...instances.values()].map(entry => entry.instance).concat(manifestResources.entries().map(handle => handle.instance))), ids: new Set(desired.components.map(component => component.id)), names: new Set(desired.components.map(component => component.name)) }),
        onError: options.onError
    });
    let unmanagedVisibility = visibilityFilter ? createUnmanaged() : null;
    const bim = createBimRuntime(() => runtimeEntries().filter(entry => entry.document.type === 'ModelLoader' && !manifestResources.isReleasing(entry.instance)).map(entry => ({ ...entry, id: entry.document.id, name: entry.document.name, instance: entry.instance as unknown as ModelLoader })), { getValue: name => name ? variables.runtime.getValue({ scope: 'project', name }) : undefined, getAlarms: () => alarms.getSnapshot() });
    const streaming = createManifestStreaming({ ...manifestResources, chunks: chunkProjection.chunks, project: manifestSource.project, camera: () => scene.camera?.instance?.position.toArray() || null, onError: options.onError, changed: measurements => {
        governance.refresh(measurements); runtimeEvents.sync(); bim.sync();
        if (!disposed && !activeSync) void initializeActions().catch(reason => options.onError?.(reason instanceof Error ? reason.message : '事件初始化失败'));
    } });
    visibleInStream = streaming.isVisible; resourceInStream = streaming.getResource;
    let helpers: { grid?: GridHelper; axes?: AxesHelper } = {};
    let pointerStart: { id: number; x: number; y: number; distance: number } | null = null;
    let previousCameraState = '';
    let pointPicker: { onPick(point: number[]): void; componentTypes?: readonly string[] } | null = null;
    let selectedTrafficDevice: string | null = null;
    let sceneUpdating = true;
    const forceComponentConfigurations = new Set<string>();
    let targetPicker: { componentId: string; onPick(target: { meshName: string; nodePath: string }): void } | null = null;
    const variables = createSceneVariables(initial, () => { if (!disposed) void update(desired); }, options.sharedVariables);
    const trends = createTrendRuntime(variables.runtime, initial.trendState);
    const protocols = createProtocolRuntime(variables.runtime);
    protocols.adopt(initial);
    const componentData = createComponentDataRuntime(variables.runtime, dataOptions, () => { queueMicrotask(() => { if (!disposed) void update(desired); }); }, {
        methods: component => componentBindingMethods(component, instances.get(component.id)?.instance),
        async invoke(id, bindings, value, current) {
            await update(desired);
            if (!current()) return;
            const instance = instances.get(id)?.instance;
            if (!instance) throw new Error('组件实例尚未就绪，无法调用绑定方法');
            await invokeBindingMethods(instance, bindings, value, () => current() && instances.get(id)?.instance === instance);
        }
    });
    const alarmSources = createAlarmSources(variables.runtime, dataOptions);
    const alarms = createAlarmRuntime(variables.runtime, Date.now, alarmSources, { autoEnabled: options.alarmEvaluationEnabled ?? options.readOnly === true, onAutoChange: enabled => alarmSources.adopt(desired, enabled) }), offAlarm = alarms.subscribe(() => { bim.refreshRuntime(); alarmEffects.sync(alarms.getSnapshot()); diagnostics.adoptAlarms(alarms.getLedgerSnapshot().history, alarms.getSnapshot().activeAlarms); }), offBimVariables = variables.runtime.subscribe(() => bim.refreshRuntime());
    const alarmEffects = createAlarmEffects(scene, () => desired, runtimeEntries, now => bim.pulse(now), () => { if (!disposed) void update(desired); });
    const runtimeEvents = bindRuntimeEvents(scene, runtimeEntries, payload => {
        if (disposed) return;
        options.onRuntimeEventSample?.(payload); if (eventsEnabled) options.onRuntimeEvent?.(payload);
    });
    const runtimeActions = createSceneActions(runtimeEntries, variables.runtime, componentData, options.onEventError ?? options.onError);
    const initializeActions = () => runtimeActions.initialize((component, instance) => {
        const state = componentReadiness(component.type, instance);
        return Boolean(state.resources && state.bindings && !state.error);
    });
    const captureCamera = (): Config => {
        const camera = scene.camera.instance;
        const target = scene.controls.instance.target;
        return { camera: { type: camera.type === 'OrthographicCamera' ? 'orthographic' : 'perspective', zoom: camera.zoom, position: camera.position.toArray(), lookAt: target.toArray(),
            ...(camera.type === 'OrthographicCamera' ? { orthographicSize: scene.camera.getConfig().orthographicSize } : {}),
            ...('fov' in camera ? { fov: camera.fov } : {}) }, controls: { target: { x: target.x, y: target.y, z: target.z } } };
    };
    const cameraChanged = () => {
        if (disposed) return;
        // 分块变化时 changed 已刷新模型治理，普通场景只在需要距离判断或诊断时刷新。
        const measurements = new ModelMeasurements();
        if (!streaming.refreshCamera(measurements)) governance.refreshCamera(measurements);
        if (options.readOnly) return;
        const camera = captureCamera(), signature = cameraSignature(camera);
        if (signature === previousCameraState) return;
        previousCameraState = signature;
        options.onCameraChange?.(camera);
    };
    const register = async (type: string) => {
        if (registered.has(type)) return;
        const load = componentLoaders[type];
        if (!load) throw new Error('尚未注册三维组件：' + type);
        const module = await load();
        if (disposed || registered.has(type)) return;
        scene.registerComponent(type, (module as Record<string, typeof Component>)[type]); registered.add(type);
    };
    const traffic = createTrafficTransform(scene, () => register('TransformControls'), () => {
        if (disposed || sceneUpdating || options.readOnly || !options.onTrafficTransform || pointPicker || targetPicker || !selectedTrafficDevice) return null;
        const component = desired.components.find(item => item.id === selectedComponent);
        const instance = component && instances.get(component.id)?.instance;
        if (!component || component.type !== 'TrafficRoadsideDeviceManager' || component.locked || !authorVisible(component) || !instance) return null;
        return { component, instance: instance as unknown as TrafficRoadsideDeviceManager, deviceId: selectedTrafficDevice };
    }, value => options.onTrafficTransform?.(value), message => (options.onTransformError ?? options.onError)?.(message));
    const transform = createComponentTransform(scene, () => register('TransformControls'), () => {
        if (disposed || sceneUpdating || options.readOnly || !options.onComponentTransform || pointPicker || targetPicker || bim.getSnapshot().querying) return null;
        const component = desired.components.find(item => item.id === selectedComponent), instance = component && instances.get(component.id)?.instance;
        if (!component || !transformableTypes.includes(component.type) || component.locked || !authorVisible(component) || !streaming.isVisible(component.id) || !instance) return null;
        const object = componentTransformRoot(instance);
        return object ? { component, instance, object } : null;
    }, value => options.onComponentTransform?.(value), message => (options.onTransformError ?? options.onError)?.(message), () => { pointerStart = null; });
    const offTransformBim = bim.subscribe(() => transform.refresh());
    const selection = options.readOnly ? null : createCanvasSelection(scene, () => {
        if (disposed || sceneUpdating) return null;
        const component = desired.components.find(item => item.id === selectedComponent), instance = component && instances.get(component.id)?.instance;
        if (!component || !instance || !authorVisible(component) || !streaming.isVisible(component.id)) return null;
        const root = componentTransformRoot(instance);
        return root && visibleHit(root) ? root : null;
    });
    const disposeHelpers = () => {
        for (const helper of Object.values(helpers)) { helper.removeFromParent(); helper.dispose(); }
        helpers = {};
    };
    // 仅复用已完成文档同步的常驻模型。分块资源的挂载和回收由 streaming 管理。
    const mountedModel = (ref: string) => {
        if (disposed || synchronized !== desired) return;
        const component = desired.components.find(item => item.type === 'ModelLoader' && item.name === ref);
        if (!component || streaming.manages(component.id)) return;
        const instance = instances.get(component.id)?.instance;
        if (!instance || instance.isDisposed || scene.componentManager.get(ref) !== instance) return;
        const model = instance as unknown as ModelLoader;
        return model.config.url ? model : undefined;
    };
    const sync = async (project: W3DProject, forceUpdate = false, retry?: ModelLoader) => {
        if (timeoutFailure) throw timeoutFailure;
        if (disposed) return;
        if (!retry) synchronized = null;
        if (forceUpdate) {
            previousScene = null; previousSceneInput = null;
            for (const component of project.components) forceComponentConfigurations.add(component.id);
        }
        const release = readiness.begin();
        const config = project.scene !== previousSceneInput ? mergeConfig(sceneDefaults, project.scene) : null;
        try {
            if (config) {
                const { background: _background, helpers: _helpers, lighting: lightConfig, ...rest } = config;
                lighting.update(lightConfig);
                scene.options.isRendering = config.isRendering !== false;
                if (previousScene?.isResize === false && config.isResize !== false) scene.renderer.resize();
                scene.update({ scene: { ...rest, renderer: rendererOptions(asRecord(rest.renderer)) }, components: [] });
                scene.renderer.enableShadow(asRecord(config.renderer).shadowEnabled === true);
                previousCameraState = cameraSignature(captureCamera());
            }
        } catch (reason) { release(); throw reason; }
        const operation = new AbortController(), cancel = () => operation.abort();
        const synchronization = { controller: operation, loaded: false, retrying: Boolean(retry), superseded: false }; activeSync = synchronization;
        abort.signal.addEventListener('abort', cancel, { once: true });
        // 在资源等待之前启动统一预算，不能等 GLB/HDR 加载结束后才计时。
        // 关闭渲染时没有首帧；仍须等待真实资源与绑定，不能伪造渲染就绪。
        const gate = readiness.wait({ signal: operation.signal, stage: project.scene.isRendering === false ? 'bindings' : 'render', deferErrorsWhileUpdating: true });
        const finishLoad = () => {
            if (synchronization.loaded) return;
            synchronization.loaded = true;
            projection = null;
            release();
            if (synchronization.superseded) operation.abort();
        };
        const load = async () => { try {
        if (retry) {
            // 另一个模型可能仍有错误。等本次目标完成后才让就绪服务判定整场。
            const state = componentReadiness('ModelLoader', retry);
            if (state.error || !state.resources || !state.bindings) await retry.loadModel();
            return;
        }
        await manifestSource.sync();
        if (disposed || synchronization.superseded) return;
        const ui = asRecord(project.ui);
        scene.scene.userData.w3dBuildingPoints = structuredClone(Array.isArray(ui.buildingPoints) ? ui.buildingPoints : []);
        scene.scene.userData.w3dBuildingPointCoordinateSystem = structuredClone(asRecord(ui.buildingPointCoordinateSystem));
        scene.scene.userData.w3dCameraViews = structuredClone(Array.isArray(ui.cameraViews) ? ui.cameraViews :
            Array.isArray(project.cameraViews) ? project.cameraViews : []);
        scene.scene.userData.w3dCurrentCameraViewId = ui.currentCameraViewId ?? null;
        trends.adopt(project.trendState); variables.adopt(project);
        componentData.adopt(project, false);
        runtimeActions.adopt(project, eventsEnabled);
        alarmSources.adopt(project, alarms.isAutoEvaluationEnabled());
        alarms.adopt(project.alarmRules);
        const components = projectComponents(project);
        projection = { project, components };
        const businessRuntime = asRecord(project.businessRuntime), nextIndustrialKey = businessRuntime.enabled ? JSON.stringify(businessRuntime) : '';
        if (industrialKey !== nextIndustrialKey) {
            const install = await loadIndustrialRuntimeInstaller();
            if (disposed) return;
            install(scene, businessRuntime, { mode: options.industrialMode || 'sandbox', playing: options.readOnly === true });
            industrialKey = nextIndustrialKey;
        }
        if (config) {
            const { background: backgroundConfig, helpers: helperConfig } = config;
            scene.getRuntimeService('render')?.configureDisplay(asRecord(config.renderer));
            if (!previousScene || JSON.stringify(previousScene.background) !== JSON.stringify(config.background)) await background.update(asRecord(backgroundConfig));
            if (disposed) return;
            if (!previousScene || JSON.stringify(previousScene.fog) !== JSON.stringify(config.fog)) {
                const { color, near, far } = asRecord(config.fog);
                scene.scene.fog = typeof color === 'string' && typeof near === 'number' && typeof far === 'number' ? new Fog(color, near, far) : null;
            }
            if (!previousScene || JSON.stringify(previousScene.helpers) !== JSON.stringify(config.helpers)) {
                disposeHelpers();
                const grid = asRecord(asRecord(helperConfig).grid), axes = asRecord(asRecord(helperConfig).axes);
                if (grid.enabled && (!options.readOnly || grid.hideInPreview === false)) {
                    const helper = new GridHelper(Number(grid.size), Number(grid.divisions), String(grid.color), String(grid.color));
                    helpers.grid = helper; scene.scene.add(helper);
                }
                if (axes.enabled && !options.readOnly) { helpers.axes = new AxesHelper(Number(axes.size)); scene.scene.add(helpers.axes); }
            }
            previousScene = config;
            previousSceneInput = project.scene;
        }
        // 引用组件可能只在 onMounted 绑定一次，先保证它依赖的模型真实就绪。
        streaming.sync(); await streaming.waitForReferences(operation.signal);
        const changes = new Map(components.map(component => [component.id, component]));
        for (const [id, entry] of instances) {
            const next = changes.get(id);
            if (manifestResources.isReleasing(entry.instance)) {
                if (!next || next.name !== entry.document.name || next.type !== entry.document.type || !isStreamedModel(next)) {
                    await manifestResources.waitForRelease(entry.instance);
                    if (disposed) return;
                }
                continue;
            }
            if (!next || next.name !== entry.document.name || next.type !== entry.document.type) {
                bim.suspendModel(componentStreamKey(id));
                await runtimeActions.release(id);
                if (disposed) return;
                scene.remove(entry.document.name);
                instances.delete(id);
            } else if (next === entry.document && !forceComponentConfigurations.has(id) &&
                (streaming.manages(id) || appliedVisibility.get(entry.instance) === authorVisible(next))) {
                changes.delete(id);
            }
        }
        for (const component of changes.values()) {
            if (disposed) return;
            let entry = instances.get(component.id);
            if (entry && manifestResources.isReleasing(entry.instance)) continue;
            if (!entry) {
                if (streaming.manages(component.id)) continue;
                await register(component.type);
                if (disposed) return;
                const instance = await scene.add(component.type, { ...structuredClone(component.config), name: component.name, id: component.id });
                if (disposed) return;
                entry = { document: component, instance }; instances.set(component.id, entry);
                forceComponentConfigurations.delete(component.id);
                owners.set(instance, component.id); owners.set(instance.componentScene, component.id);
            } else if (forceComponentConfigurations.delete(component.id) || entry.document.config !== component.config && JSON.stringify(entry.document.config) !== JSON.stringify(component.config)) {
                // SDK 可能先改配置再异步失败，记录本次请求后才能在撤销时重新应用旧配置。
                entry.document = component;
                const config = { ...structuredClone(component.config), name: component.name, id: component.id };
                if (component.type === 'ModelLoader') { bim.suspendModel(componentStreamKey(component.id)); await (entry.instance as unknown as ModelLoader).updateConfig(config, { replaceMeshConfig: true, replaceBakedLightingConfig: true }); }
                else if (component.type === 'PointTypeMarkerManager') await (entry.instance as unknown as PointTypeMarkerManager).updateConfig(config, { replaceConfigSections: true });
                else await entry.instance.updateConfig(config);
            }
            if (disposed) return;
            if (streaming.manages(component.id)) {
                // 分块统一在刷新驻留状态时同步可见性，避免重复覆盖仅碰撞模型的隐藏状态。
                appliedVisibility.delete(entry.instance);
            } else {
                const visible = authorVisible(component);
                if (appliedVisibility.get(entry.instance) !== visible) { entry.instance.setVisible(visible, { emit: false }); appliedVisibility.set(entry.instance, visible); }
            }
            entry.document = component;
        }
        if (disposed) return;
        streaming.sync(); await streaming.waitForActive(operation.signal);
        governance.sync(); runtimeEvents.sync(); runtimeActions.sync(); await initializeActions(); bim.sync(); alarmEffects.sync(alarms.getSnapshot()); alarmEffects.sceneSynced();
        synchronized = project;
        } finally { finishLoad(); } };
        try {
            await Promise.all([load(), gate]);
            if (options.readOnly) {
                for (const { instance } of runtimeEntries()) {
                    operation.signal.throwIfAborted();
                    const component = instance as Component & { prepareRuntime?: (options: { async: boolean; syncBatches: boolean; chunkSize: number; delayMs: number; signal: AbortSignal }) => unknown };
                    await component.prepareRuntime?.({ async: true, syncBatches: true, chunkSize: 8, delayMs: 16, signal: operation.signal });
                }
                if (!disposed && !synchronization.superseded && project === desired) componentData.adopt(project, true);
            }
            if (!disposed && !synchronization.superseded && project === desired) firstReady = true;
        }
        catch (reason) {
            if (synchronization.superseded && operation.signal.aborted && asRecord(reason).name === 'AbortError') return;
            if (asRecord(reason).code === 'SCENE_READINESS_TIMEOUT') {
                const pending = asRecord(reason).pendingComponents;
                if (!Array.isArray(pending) || !pending.some(item => item.type === 'ModelLoader' && mountedModel(item.ref))) {
                    timeoutFailure = reason;
                    dispose();
                }
            }
            throw reason;
        } finally {
            if (activeSync === synchronization) activeSync = null;
            operation.abort(); abort.signal.removeEventListener('abort', cancel);
            // 重试再次超时时请求可能仍在传输，不能让旧批次一直阻挡下一次就绪等待。
            if (retry) finishLoad();
            if (project === desired) { sceneUpdating = false; traffic.refresh(); transform.refresh(); selection?.refresh(); }
        }
    };
    const raycast = (event: MouseEvent) => canvasRaycast(scene, event, runtimeEntries().map(entry => ({ id: entry.document.id, instance: entry.instance, visible: entry.pickable && authorVisible(entry.document) })), options.onEventError);
    const ownerOf = (hit: CanvasIntersection): string | null => {
        if (hit.componentId) return hit.componentId;
        let object: Object3D | null = hit.object;
        while (object) { const id = owners.get(object); if (id) return id; object = object.parent; }
        return null;
    };
    const pointerDown = (event: PointerEvent) => { pointerStart = event.button !== 0 || event.target !== scene.renderer.instance.domElement || traffic.dragging() || transform.dragging() ? null : { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 }; };
    const pointerMove = (event: PointerEvent) => { if (pointerStart?.id === event.pointerId) pointerStart.distance = Math.max(pointerStart.distance, Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y)); };
    const pointerCancel = () => { pointerStart = null; };
    const pointerUp = (event: PointerEvent) => {
        pointerMove(event);
        const start = pointerStart;
        pointerStart = null;
        if (event.button !== 0 || !start || start.id !== event.pointerId || start.distance > 5) return;
        const querying = bim.getSnapshot().querying, selecting = event.ctrlKey || event.metaKey;
        if (!querying && (options.readOnly || (!pointPicker && !targetPicker && !selecting))) return;
        hits: for (const hit of raycast(event)) {
            if (!pointPicker && !targetPicker && querying) { const selected = bim.pick(hit); if (selected) { if (selected.source === 'component') options.onSelect?.(selected.id); return; } continue; }
            const owner = ownerOf(hit);
            if (owner) {
                    if (targetPicker) {
                        if (owner !== targetPicker.componentId) continue;
                        const resolved = scene.eventSystem.resolveIntersectEventTarget(hit);
                        const modelTarget = asRecord(resolved.modelTarget), identity = getModelHitIdentity(resolved.object);
                        const picked = targetPicker;
                        targetPicker = null;
                        const component = desired.components.find(item => item.id === owner);
                        if (component) options.onCanvasSelect?.(hitSubSelection(describeCanvasHit(scene, hit, component)));
                        traffic.refresh(); transform.refresh();
                        picked.onPick({ meshName: String(modelTarget.meshName || identity.meshName), nodePath: String(modelTarget.nodePath || identity.nodePath) });
                        return;
                    }
                    if (pointPicker) {
                        const component = desired.components.find(item => item.id === owner);
                        if (pointPicker.componentTypes && (!component || !pointPicker.componentTypes.includes(component.type))) continue hits;
                        const picked = pointPicker; pointPicker = null; traffic.refresh(); transform.refresh(); picked.onPick(hit.point.toArray().map(value => Math.round(value * 10000) / 10000));
                    }
                    else {
                        const entry = instances.get(owner);
                        const deviceId = entry?.document.type === 'TrafficRoadsideDeviceManager'
                            ? (entry.instance as unknown as TrafficRoadsideDeviceManager).getDeviceIdFromObject(hit.object) : null;
                        bim.selectComponent(owner);
                        if (deviceId && options.onTrafficSelect) options.onTrafficSelect(owner, deviceId);
                        else options.onSelect?.(owner);
                        const component = desired.components.find(item => item.id === owner);
                        options.onCanvasSelect?.(component ? hitSubSelection(describeCanvasHit(scene, hit, component)) : null);
                    }
                    return;
            }
        }
        if (!pointPicker && !targetPicker && selecting) { bim.selectComponent(null); options.onSelect?.(null); options.onCanvasSelect?.(null); }
    };
    const resize = new ResizeObserver(() => { if (scene.isInitialized && !disposed && desired.scene.isResize !== false) scene.renderer.resize(); });
    const initialization = scene.init();
    let ready = initialization.then(async () => {
        if (disposed) { scene.stop(); scene.renderer?.instance?.domElement.remove(); return; }
        scene.eventSystem.enabled = eventsEnabled || eventSamplingEnabled;
        scene.controls.instance.addEventListener('end', cameraChanged);
        resize.observe(container); container.addEventListener('pointerdown', pointerDown); container.addEventListener('pointermove', pointerMove); container.addEventListener('pointerup', pointerUp); container.addEventListener('pointercancel', pointerCancel);
        await sync(desired);
    });
    let pending = ready;
    let queued = false, forceQueued = false;
    const retryTarget = (ref: string) => sceneUpdating || activeSync || queued ? undefined : mountedModel(ref);
    const retryModel = (ref: string) => {
        const model = retryTarget(ref);
        if (!model) return Promise.reject(new Error('模型已变化或场景正在更新，请重试场景'));
        sceneUpdating = true;
        traffic.refresh(); transform.refresh();
        pending = sync(desired, false, model);
        // 已经拿到旧 Promise 的调用方仍会收到原错误，之后的首次就绪等待跟随当前重试。
        if (!firstReady) ready = pending;
        return pending;
    };
    const update = (project: W3DProject, forceUpdate = false) => {
        if (disposed) return Promise.reject(new Error('场景已释放'));
        if (timeoutFailure) return Promise.reject(timeoutFailure);
        // SDK 写入串行完成后，让新文档接替旧的就绪等待，避免空绑定阻塞后续补齐。
        if (project !== desired && activeSync) { activeSync.superseded = true; if (activeSync.loaded || activeSync.retrying) activeSync.controller.abort(); }
        desired = project;
        projection = null;
        sceneUpdating = true; traffic.refresh(); transform.refresh();
        protocols.adopt(project);
        componentData.adopt(project, false);
        alarmSources.adopt(project, alarms.isAutoEvaluationEnabled());
        void manifestSource.sync();
        // 等待同一次 SDK 写入的请求共享完成信号，并保留期间的强制刷新要求。
        forceQueued ||= forceUpdate;
        if (queued) return pending;
        queued = true;
        pending = pending.catch(() => {}).then(() => {
            queued = false;
            const force = forceQueued;
            forceQueued = false;
            return sync(desired, force);
        });
        pending.catch(reason => { if (!disposed) options.onError?.(reason instanceof Error ? reason.message : '场景更新失败'); });
        return pending;
    };
    const dispose = () => {
        if (disposal) return disposal;
        disposed = true; pointPicker = null; targetPicker = null; forceComponentConfigurations.clear(); abort.abort(); resize.disconnect();
        container.removeEventListener('pointerdown', pointerDown); container.removeEventListener('pointermove', pointerMove); container.removeEventListener('pointerup', pointerUp); container.removeEventListener('pointercancel', pointerCancel);
        scene.controls?.instance.removeEventListener('end', cameraChanged);
        scene.eventSystem.enabled = false;
        scene.stop(); unmanagedVisibility?.dispose(); unmanagedVisibility = null;
        scene.renderer?.instance?.domElement.remove();
        streaming.pause();
        componentData.suspend();
        offAlarm(); offBimVariables(); offTransformBim(); diagnostics.dispose(); trends.dispose();
        const eventsClosed = runtimeActions.shutdown();
        const trafficClosed = traffic.dispose();
        const transformClosed = transform.dispose();
        selection?.dispose();
        // 卸载动作仍可使用组件、变量与公共来源，统一等动作和 IndexedDB 初始化结束再释放。
        disposal = Promise.allSettled([eventsClosed, initialization, trafficClosed, transformClosed]).then(async () => {
            await streaming.dispose();
            await manifestResources.dispose();
            runtimeActions.dispose(); alarmEffects.dispose(); alarms.dispose(); alarmSources.dispose(); componentData.dispose(); manifestSource.dispose(); chunkProjection.dispose(); governance.dispose(); runtimeEvents.dispose(); bim.dispose(); variables.dispose(); disposeHelpers(); background.dispose(); lighting.dispose();
            scene.dispose();
            protocols.dispose(); instances.clear();
        });
        return disposal;
    };
    const previewReadable = () => !disposed && options.readOnly && !sceneUpdating;
    const previewEntry = (id: string) => {
        if (!previewReadable()) return undefined;
        const entry = instances.get(id);
        return entry && !manifestResources.isReleasing(entry.instance) && entry.instance.componentScene.parent ? entry : undefined;
    };
    return {
        get ready() { return ready; }, update, canRetryModel: (ref: string) => Boolean(retryTarget(ref)), retryModel, captureCamera, variables: variables.runtime,
        adoptCapturedCamera(previous: W3DProject, project: W3DProject, camera: Config) {
            if (disposed || sceneUpdating || activeSync || desired !== previous) return false;
            const signature = cameraSignature(camera);
            if (signature !== cameraSignature(captureCamera())) return false;
            // 相机已由控制器更新，只同步文档，避免重新编译场景和等待首帧。
            if (synchronized === previous) synchronized = project;
            desired = project;
            previousSceneInput = project.scene;
            previousScene = mergeConfig(sceneDefaults, project.scene);
            previousCameraState = signature;
            return true;
        },
        getAlarmSources: () => alarmSources,
        getDataBinding: () => componentData,
        getProtocolConnections: () => protocols,
        getActions: () => runtimeActions,
        getAlarmEffects: () => alarmEffects,
        setEventsEnabled(enabled: boolean) { if (disposed) return; eventsEnabled = enabled; runtimeActions.adopt(desired, enabled); scene.eventSystem.enabled = enabled || eventSamplingEnabled; if (enabled) void initializeActions().catch(reason => options.onError?.(reason instanceof Error ? reason.message : '事件初始化失败')); },
        setEventSamplingEnabled(enabled: boolean) { if (disposed) return; eventSamplingEnabled = enabled; scene.eventSystem.enabled = eventsEnabled || enabled; },
        setVisibilityFilter(filter: W3DRuntimeOptions['visibilityFilter']) { if (disposed || visibilityFilter === filter) return; visibilityFilter = filter; if (filter) { unmanagedVisibility ??= createUnmanaged(); unmanagedVisibility.sync(); } else { unmanagedVisibility?.dispose(); unmanagedVisibility = null; } void update(desired); },
        setPreviewComponentVisibility(id: string, visible: boolean) {
            const entry = previewEntry(id);
            if (!entry) return false;
            if (visible && (!streaming.isVisible(id) || (visibilityFilter && !visibilityFilter(entry.document)))) return false;
            entry.instance.setVisible(visible, { emit: false });
            if (entry.instance.componentScene.visible !== visible) return false;
            previewVisibility.set(id, visible);
            appliedVisibility.set(entry.instance, visible);
            return true;
        },
        getPreviewComponentBounds(id: string) {
            const root = previewEntry(id)?.instance.componentScene;
            if (!root?.visible) return null;
            const bounds = new Box3().setFromObject(root);
            return bounds.isEmpty() ? null : bounds;
        },
        getPreviewCameraTour(id: string) {
            const entry = previewEntry(id);
            return entry?.document.type === 'CameraTour' && entry.instance.isMounted ? entry.instance as unknown as CameraTour : null;
        },
        getPreviewAnimatedModel(id: string) {
            const entry = previewEntry(id);
            return entry?.document.type === 'ModelLoader' && entry.instance.isMounted ? entry.instance as unknown as ModelLoader : null;
        },
        inspectPreviewComponentVisibility(id: string) {
            if (!previewReadable() || !desired.components.some(component => component.id === id)) return null;
            const root = instances.get(id)?.instance.componentScene;
            let visible = true;
            for (let node: Object3D | null = root ?? null; node; node = node.parent) {
                visible = visible && node.visible;
                if (node === scene.scene) return { mounted: true, visible };
            }
            return { mounted: false, visible: false };
        },
        getScene: () => disposed ? null : scene,
        getCanvasDiagnostics: () => disposed || !scene.isInitialized ? null : canvasDiagnostics(scene, desired, selectedComponent, governance.getFrameSample()?.fps ?? null, alarms.getSnapshot().activeAlarms.length),
        getDiagnostics: () => diagnostics,
        getTrends: () => trends,
        getGovernance: () => governance,
        getStreaming: () => streaming,
        getManifestSource: () => manifestSource,
        getBim: () => bim,
        getAlarms: () => alarms,
        refreshMarkerSnapshot(id: string) {
            if (disposed || !desired.components.some(component => component.id === id && component.type === 'PointTypeMarkerManager')) return Promise.reject(new Error('点位组件已移除或场景已释放'));
            forceComponentConfigurations.add(id);
            return update(desired);
        },
        refreshModelBakedLighting(id: string, document: W3DProject = desired) {
            if (disposed || !document.components.some(component => component.id === id && component.type === 'ModelLoader')) return Promise.reject(new Error('模型组件已移除或场景已释放'));
            forceComponentConfigurations.add(id);
            return update(document);
        },
        setSelectedComponent(id: string | null, deviceId: string | null = null) {
            if (selectedComponent === id && selectedTrafficDevice === deviceId) return;
            selectedComponent = id; selectedTrafficDevice = deviceId;
            traffic.refresh(); transform.refresh(); streaming.refresh();
            selection?.refresh();
            const selected = bim.getSnapshot().selection;
            if (selected?.source !== 'component' || selected.id !== id) bim.selectComponent(id);
        },
        setTrafficTransformMode(mode: TrafficTransformMode) { traffic.setMode(mode); },
        cancelTrafficTransform() { traffic.cancel(); },
        setComponentTransformMode(mode: ComponentTransformMode) { transform.setMode(mode); },
        cancelComponentTransform() { transform.cancel(); },
        getCanvasPick(event: MouseEvent): CanvasPick | null {
            if (disposed || options.readOnly || sceneUpdating || pointPicker || targetPicker || traffic.dragging() || transform.dragging()) return null;
            const intersections = raycast(event), hits = intersections.flatMap(hit => { const component = desired.components.find(item => item.id === ownerOf(hit)); return component ? [describeCanvasHit(scene, hit, component)] : []; });
            const point = intersections[0]?.point || scene.eventSystem.raycaster.intersectGround(event);
            return { hits, worldPoint: point ? point.toArray().map(value => Math.round(value * 10000) / 10000) : null };
        },
        placement(clientX: number, clientY: number): number[] | null {
            if (disposed || !scene.isInitialized) return null;
            const event = new MouseEvent('drop', { clientX, clientY }), hits = raycast(event).filter(hit => ownerOf(hit));
            const point = hits[0]?.point || scene.eventSystem.raycaster.intersectGround(event);
            return point ? point.toArray().map(value => Math.round(value * 10000) / 10000) : null;
        },
        pickPoint(onPick: (point: number[]) => void, componentTypes: readonly string[] = ['ModelLoader', 'GaussianSplatLoader']) {
            if (disposed || options.readOnly) throw new Error('当前场景无法拾取坐标');
            if (targetPicker) throw new Error('请先结束模型目标拾取');
            const operation = { onPick, componentTypes };
            pointPicker = operation;
            traffic.refresh(); transform.refresh();
            return () => { if (pointPicker === operation) { pointPicker = null; traffic.refresh(); transform.refresh(); } };
        },
        pickModelTarget(componentId: string, onPick: (target: { meshName: string; nodePath: string }) => void) {
            if (disposed || options.readOnly || !instances.has(componentId)) throw new Error('当前模型尚未就绪，无法拾取');
            if (pointPicker || targetPicker) throw new Error('请先结束当前拾取');
            const operation = { componentId, onPick };
            targetPicker = operation;
            traffic.refresh(); transform.refresh();
            return () => { if (targetPicker === operation) { targetPicker = null; traffic.refresh(); transform.refresh(); } };
        },
        focus(id?: string) {
            if (disposed) return;
            const target = id ? instances.get(id)?.instance.componentScene : scene.scene;
            if (!target) return;
            const bounds = new Box3().setFromObject(target);
            if (bounds.isEmpty()) return;
            const center = bounds.getCenter(new Vector3());
            const distance = Math.max(bounds.getSize(new Vector3()).length(), 2);
            scene.camera.instance.position.copy(center).add(new Vector3(distance, distance * 0.6, distance));
            scene.controls.instance.target.copy(center); scene.controls.instance.update(); cameraChanged();
        },
        dispose
    };
}
export type W3DRuntime = ReturnType<typeof mountW3DScene>;
