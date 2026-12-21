import { Box3, Vector3, type Mesh, type Object3D } from 'three';
import type { Scene } from '@w3d/engine';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import { asRecord, type W3DComponent, type W3DProject } from '../../core/index.js';
import { governanceDistance, governanceGroups, governanceLod, modelGovernance } from './config.js';
import { governanceSettings, governanceState } from './settings.js';
import type { StreamResourceState } from './streaming/controller.js';
import { createSceneFrameSampler } from './frames.js';
import { ModelMeasurements } from './measurements.js';

export interface ModelGovernanceState { id: string; distance: number | null; distanceText: string; bounds: number | null; boundsCenter: number[] | null; vertices: number | null; triangles: number | null; meshCount: number; activeMeshCount: number; visible: boolean; culled: boolean; level: 'high' | 'medium' | 'low'; hiddenByOrganization: string[]; loadState: 'loading' | 'loaded' | 'unloaded' | 'unloading' | 'waiting' | 'error'; governanceEnabled: boolean; streamingPending: boolean; riskFlags: string[] }
export interface GovernanceSceneState { drawCalls: number | null; frameTriangles: number | null; geometries: number | null; textures: number | null; fps: number | null }
interface OwnedModel { instance: ModelLoader; root: Object3D; meshes: Mesh[]; controlled: boolean; baseVisible: boolean }
export function createModelGovernance(scene: Scene, document: () => W3DProject, options: { readOnly?: boolean; filter(component: W3DComponent): boolean; streaming?(id: string): StreamResourceState | undefined; releasing?(id: string): boolean }) {
    const owned = new Map<string, OwnedModel>(), listeners = new Set<() => void>(), box = new Box3(), size = new Vector3(), center = new Vector3();
    const frames = createSceneFrameSampler(scene);
    let updatedAt: number | null = null;
    let snapshot: Record<string, ModelGovernanceState> = {}, timer: ReturnType<typeof setInterval> | undefined, disposed = false, changed = false;
    let sceneSnapshot: GovernanceSceneState = { drawCalls: null, frameTriangles: null, geometries: null, textures: null, fps: null };
    const write = (object: Object3D, key: 'visible' | 'castShadow' | 'receiveShadow', value: boolean) => { if (object[key] !== value) { object[key] = value; changed = true; } };
    const authorVisible = (component: W3DComponent) => !options.releasing?.(component.id) && (options.readOnly ? component.previewVisible !== false : component.visible !== false) && options.filter(component);
    const restore = (entry: OwnedModel, component?: W3DComponent) => { if (!entry.controlled || !component) return; write(entry.root, 'visible', authorVisible(component)); for (const mesh of entry.meshes) { const value = asRecord(asRecord(component.config.mesh)[mesh.name]).visible; write(mesh, 'visible', value === undefined ? entry.instance.meshVisibilityDefaults.get(mesh) !== false : value !== false); write(mesh, 'castShadow', component.config.castShadow === true); write(mesh, 'receiveShadow', component.config.receiveShadow === true); } entry.instance.setPerformanceRenderVisible?.(authorVisible(component)); entry.controlled = false; };
    const refresh = (measurements = new ModelMeasurements()) => {
        if (disposed) return;
        changed = false;
        const project = document(), groups = governanceGroups(project), settings = governanceSettings(governanceState(project).settings), next: Record<string, ModelGovernanceState> = {};
        const models = new Map(project.components.filter(item => item.type === 'ModelLoader').map(item => [item.id, item]));
        for (const [id, entry] of owned) {
            const component = models.get(id);
            if (!component || scene.componentManager.get(component.name) !== entry.instance as unknown) {
                restore(entry, component);
                owned.delete(id);
            }
        }
        for (const component of models.values()) {
            const instance = scene.componentManager.get(component.name) as unknown as ModelLoader | null, config = modelGovernance(component.config.largeScene), root = instance?.componentScene;
            const streamed = options.streaming?.(component.id);
            if (!instance || !root) {
                if (streamed) {
                    const previous = snapshot[component.id], boundsCenter = streamed.center, distance = scene.camera?.instance ? scene.camera.instance.position.distanceTo(center.fromArray(boundsCenter)) : null;
                    next[component.id] = { id: component.id, distance, distanceText: governanceDistance(distance), bounds: previous?.bounds ?? null, boundsCenter, vertices: previous?.vertices ?? null, triangles: streamed.stats.triangles, meshCount: previous?.meshCount ?? 0, activeMeshCount: 0, visible: false, culled: false, level: governanceLod(config, distance), hiddenByOrganization: [], loadState: streamed.state, governanceEnabled: config.enabled, streamingPending: false, riskFlags: !settings.diagnosticsEnabled ? [] : streamed.state === 'unloaded' ? ['已按分块释放'] : streamed.error ? [streamed.error] : [] };
                }
                continue;
            }
            const { meshes, bounds, geometry } = measurements.read(instance);
            let entry = owned.get(component.id); if (!entry || entry.root !== root || entry.instance !== instance) { if (entry) restore(entry, component); entry = { instance, root, meshes, controlled: false, baseVisible: authorVisible(component) }; owned.set(component.id, entry); } else entry.meshes = meshes;
            const camera = scene.camera?.instance; let distance: number | null = null;
            if (camera && bounds) distance = camera.position.distanceTo(center.fromArray(bounds.center));
            else if (camera) distance = camera.position.distanceTo(root.getWorldPosition(center));
            const hiddenByOrganization = (['zone', 'floor', 'chunk'] as const).filter(key => config.organization[key] && asRecord(groups[key])[config.organization[key]] === false), culled = config.enabled && config.distanceCulling.enabled && distance !== null && distance > config.distanceCulling.maxVisibleDistance, level = governanceLod(config, distance), visible = authorVisible(component) && !culled && !hiddenByOrganization.length, control = config.enabled || hiddenByOrganization.length > 0 || Boolean(streamed);
            let hiddenCount = 0;
            if (control) {
                entry.controlled = true; write(root, 'visible', visible);
                if (instance.performanceBatchState) instance.setPerformanceRenderVisible(visible);
                else for (const mesh of meshes) {
                    const author = asRecord(asRecord(component.config.mesh)[mesh.name]), baseVisible = author.visible === undefined ? instance.meshVisibilityDefaults.get(mesh) !== false : author.visible !== false, interactive = [component.config.interactiveMeshes, component.config.eventInteractiveMeshes].some(value => value === '*' || Array.isArray(value) && value.includes(mesh.name));
                    let lodVisible = true;
                    if (visible && config.enabled && config.lod.enabled && level !== 'high' && !(config.lod.preserveInteractiveMeshes && interactive) && bounds?.maxDim) { box.setFromObject(mesh); box.getSize(size); const ratio = Math.max(size.x, size.y, size.z) / bounds.maxDim; lodVisible = ratio >= (level === 'low' ? config.lod.lowMeshRatio : config.lod.mediumMeshRatio); }
                    write(mesh, 'visible', baseVisible && lodVisible); if (baseVisible && !lodVisible) hiddenCount++;
                    write(mesh, 'castShadow', component.config.castShadow === true && level === 'high'); write(mesh, 'receiveShadow', component.config.receiveShadow === true && (level === 'high' || level === 'medium' && mesh.visible));
                }
            } else { restore(entry, component); if (entry.baseVisible !== authorVisible(component)) write(root, 'visible', authorVisible(component)); }
            entry.baseVisible = authorVisible(component);
            const flags = []; if (geometry && geometry.triangles >= (config.thresholds.trianglesWarning || settings.thresholds.modelTrianglesWarning)) flags.push('三角面 ' + geometry.triangles.toLocaleString('zh-CN')); if (meshes.length >= (config.thresholds.meshesWarning || settings.thresholds.modelMeshesWarning)) flags.push('Mesh ' + meshes.length); if (distance !== null && distance >= settings.thresholds.modelDistanceWarning) flags.push('距离 ' + governanceDistance(distance)); if (culled) flags.push('已被距离治理隐藏'); if (hiddenCount && config.lod.enabled) flags.push('LOD 隐藏 ' + hiddenCount + ' Mesh');
            next[component.id] = { id: component.id, distance, distanceText: governanceDistance(distance), bounds: bounds?.maxDim ?? null, boundsCenter: bounds?.center ?? null, vertices: geometry?.vertices ?? null, triangles: geometry?.triangles ?? null, meshCount: meshes.length, activeMeshCount: visible ? meshes.filter(mesh => mesh.visible).length : 0, visible, culled, level, hiddenByOrganization, loadState: options.releasing?.(component.id) || streamed?.state === 'unloading' ? 'unloading' : instance.isLoading ? 'loading' : instance.loadError ? 'error' : instance.model ? 'loaded' : 'waiting', governanceEnabled: config.enabled, streamingPending: config.streaming.enabled && !streamed, riskFlags: settings.diagnosticsEnabled ? flags : [] };
        }
        if (changed) scene.getRuntimeService?.('render')?.invalidate('model-governance');
        updatedAt = Date.now();
        const info = scene.renderer?.instance?.info, nextScene: GovernanceSceneState = { drawCalls: info?.render?.calls ?? null, frameTriangles: info?.render?.triangles ?? null, geometries: info?.memory?.geometries ?? null, textures: info?.memory?.textures ?? null, fps: frames.getSample()?.fps ?? null };
        if (JSON.stringify(next) !== JSON.stringify(snapshot) || JSON.stringify(nextScene) !== JSON.stringify(sceneSnapshot)) { snapshot = next; sceneSnapshot = nextScene; for (const listener of listeners) listener(); }
    };
    const schedule = () => {
        if (timer) { clearInterval(timer); timer = undefined; }
        if (disposed) return;
        const project = document(), settings = governanceSettings(governanceState(project).settings);
        const observed = listeners.size > 0 || settings.diagnosticsEnabled;
        // 编辑器状态栏只采样帧率，不为此启动模型扫描。
        frames.setActive(!options.readOnly || observed);
        if (observed || project.components.some(item => item.type === 'ModelLoader' && modelGovernance(item.config.largeScene).enabled)
            || Object.values(governanceGroups(project)).some(value => Object.values(asRecord(value)).includes(false))) {
            timer = setInterval(refresh, Math.max(400, settings.autoRefreshMs));
        }
    };
    return {
        getSnapshot: () => snapshot, getSceneSnapshot: () => sceneSnapshot, getUpdatedAt: () => updatedAt, getFrameSample: frames.getSample,
        subscribe(listener: () => void) { listeners.add(listener); refresh(); schedule(); return () => { listeners.delete(listener); schedule(); }; },
        sync() { refresh(); schedule(); },
        refresh,
        refreshCamera(measurements: ModelMeasurements) { if (timer) refresh(measurements); },
        dispose() {
            disposed = true; frames.dispose(); updatedAt = null;
            if (timer) clearInterval(timer);
            timer = undefined;
            const components = new Map(document().components.map(item => [item.id, item]));
            for (const [id, entry] of owned) restore(entry, components.get(id));
            owned.clear(); listeners.clear(); snapshot = {};
            sceneSnapshot = { drawCalls: null, frameTriangles: null, geometries: null, textures: null, fps: null };
        }
    };
}
