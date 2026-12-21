import { Box3, Vector3 } from 'three';
import { sceneEntitySources, selectSceneEntity, type SceneEntitySource } from '../../monitor/scene-adapter';
import { createSceneTrackingHandler, type SceneTrackingControl } from './tracking';
import { instanceLegend } from './legend-instances';
import { sceneComponentType as typeOf } from '../../monitor/scene-adapter';
import type { SceneLegendSource } from './legend-model';
export type { SceneLegendSource } from './legend-model';
export type SceneControl = SceneTrackingControl | {
    type: 'patrol';
    ref: string;
    action: 'start' | 'pause' | 'resume' | 'stop';
} | {
    type: 'inspect';
} | {
    type: 'visibility';
    ref: string;
    visible: boolean;
} | {
    type: 'view';
    ref: string;
} | {
    type: 'overview';
} | {
    type: 'focus';
    ref: string;
} | {
    type: 'entity';
    ref: string;
    entityRef: string;
    focus: boolean;
} | {
    type: 'tour';
    ref: string;
    action: 'start' | 'pause' | 'resume' | 'stop';
} | {
    type: 'floor';
    ref: string;
    floorRef: string;
    action: 'select' | 'isolate';
} | {
    type: 'floorVisibility';
    ref: string;
    floorRef: string;
    visible: boolean;
} | {
    type: 'building';
    ref: string;
    action: 'explode' | 'reset' | 'showAll' | 'clear' | 'prepare';
} | {
    type: 'legend';
    ref: string;
    categoryRef: string;
    visible: boolean;
} | {
    type: 'time';
    ref: string;
    owner: string;
    action: 'history';
    at: number;
    entities: Record<string, unknown>[];
} | {
    type: 'time';
    ref: string;
    owner: string;
    action: 'live';
};
export interface SceneFeature {
    ref: string;
    name: string;
    type: string;
    visible: boolean;
    canFocus: boolean;
}
export interface SceneSnapshot {
    features: SceneFeature[];
    views: Array<{
        ref: string;
        name: string;
    }>;
    tours: Array<{
        ref: string;
        name: string;
        playing: boolean;
        paused: boolean;
    }>;
    buildings: Array<{
        ref: string;
        name: string;
        exploded: boolean;
        floors: SceneFloor[];
    }>;
    legends: SceneLegendSource[];
    entitySources: SceneEntitySource[];
    timeSources: Array<{
        ref: string;
        name: string;
        maxEntities: number;
        mode: 'live' | 'history';
        at: number | null;
        owner: string | null;
    }>;
    patrols: Array<{
        ref: string;
        name: string;
        ready: boolean;
        isPlaying: boolean;
        isPaused: boolean;
        isInspecting: boolean;
        progress: number;
        routePoints: number;
        inspectionPoints: number;
    }>;
    trackers: Array<{
        ref: string;
        name: string;
        following: string | null;
        owner: string | null;
        entities: number;
    }>;
    cameras: Array<{
        ref: string;
        name: string;
        points: number;
    }>;
}
export interface SceneFloor {
    ref: string;
    name: string;
    loaded: boolean;
    visible: boolean;
    mixed: boolean;
    selected: boolean;
}
const componentsOf = (scene: any): any[] => [...(scene.componentManager?.components || scene.components || new Map()).values()];
const refOf = (component: any) => String(component.config?.id || component.name);
function unique<T>(items: T[], match: (item: T) => boolean, label: string): T {
    const found = items.filter(match);
    if (found.length !== 1)
        throw new Error(found.length ? `${label}不唯一，请指定目标` : `未找到${label}`);
    return found[0];
}
function savedViews(scene: any): any[] {
    const data = scene.scene?.userData || {};
    const managed = data.w3dCameraViews || data.cameraViews;
    return Array.isArray(managed) && managed.length ? managed : componentsOf(scene).filter(item => typeOf(item) === 'CameraTour').flatMap(item => item.config?.views || []);
}
function floorSnapshot(component: any): SceneFloor[] {
    const floors: Map<string, any[]> = component.floors || new Map();
    const configured = Object.keys(component.config?.floorMap || {});
    const order = (component.config?.floorOrder || []).filter((ref: unknown) => configured.includes(String(ref)) || floors.has(String(ref)));
    const keys = [...new Set<string>([...order, ...configured, ...floors.keys()].map(String))];
    return keys.map(ref => {
        const objects = floors.get(ref) || [];
        const visibility = objects.map(object => object.userData?.__w3dPerformanceBatchProxy?.proxyVisible ?? object.visible !== false);
        return { ref, name: String(component.config?.floorMap?.[ref]?.label || `${ref} 层`), loaded: objects.length > 0, visible: visibility.some(Boolean), mixed: visibility.some(Boolean) && visibility.some(value => !value), selected: String(component.selectedFloorIndex) === ref };
    });
}
function sceneLegends(components: any[]): SceneLegendSource[] {
    return components.flatMap((component): SceneLegendSource[] => {
        const base = { ref: refOf(component), name: component.name, visible: component.visible !== false };
        if (typeOf(component) === 'PointTypeMarkerManager') {
            // 使用 SDK 已归一化的类型和点位，避免原配置与实际渲染数量／颜色不一致。
            const types: any[] = [...(component._typeMap || new Map()).values()];
            const points: any[] = component.getAllPoints();
            const grouped = new Map<string, any[]>();
            for (const point of points) {
                const key = String(point.typeId);
                if (!grouped.has(key))
                    grouped.set(key, []);
                grouped.get(key)!.push(point);
            }
            return [{ ...base, kind: 'categories', stops: [], entries: types.map(type => {
                        const members = grouped.get(String(type.id)) || [];
                        const colors = new Set(members.map(point => point.color || type.color));
                        const color = type.resourceType === 'image' && !component.config.imageTintEnabled || colors.size > 1 ? null : colors.size ? [...colors][0] : type.color;
                        return { ref: String(type.id), name: String(type.name || type.id), color: color === null ? null : String(color), count: members.length, visible: type.visible !== false };
                    }) }];
        }
        if (typeOf(component) === 'Heatmap') {
            const ready = component.getLastRenderInfo().pointCount > 0;
            return [{ ...base, kind: 'heatmap', entries: [], stops: ready ? component.getLegendStops() : [] }];
        }
        if (typeOf(component) === 'InstancedModel')
            return [instanceLegend(component)];
        return [];
    });
}
function vector(value: any): [
    number,
    number,
    number
] {
    const values = Array.isArray(value) ? value.slice(0, 3) : [value?.x, value?.y, value?.z];
    if (values.length !== 3 || !values.every(Number.isFinite))
        throw new Error('保存的视角缺少有效坐标');
    return values as [
        number,
        number,
        number
    ];
}
function cameraSnapshot(scene: any) {
    const camera = scene.camera.instance;
    return { position: camera.position.toArray(), target: scene.controls.instance.target.toArray(), cameraType: camera.isOrthographicCamera ? 'orthographic' : 'perspective', fov: camera.fov, zoom: camera.zoom };
}
const initialViews = new WeakMap<object, ReturnType<typeof cameraSnapshot>>();
function applyView(scene: any, view: any) {
    const position = vector(view.position);
    const target = vector(view.target ?? view.lookAt ?? view.controlsTarget ?? view.orbitTarget);
    const type = view.cameraType || (view.perspectiveParams ? 'perspective' : 'orthographic');
    scene.camera.updateConfig({ type });
    // updateConfig 可替换相机实例，必须在切换之后读取。
    const camera = scene.camera.instance;
    const controls = scene.controls.instance;
    if ((type === 'orthographic') !== Boolean(camera.isOrthographicCamera))
        throw new Error('当前场景运行时不支持此视角的相机类型');
    camera.position.set(...position);
    controls.target.set(...target);
    if (camera.isPerspectiveCamera && Number.isFinite(view.fov ?? view.perspectiveParams?.fov))
        camera.fov = view.fov ?? view.perspectiveParams.fov;
    if (camera.isOrthographicCamera && Number.isFinite(view.zoom ?? view.orthographicParams?.zoom))
        camera.zoom = view.zoom ?? view.orthographicParams.zoom;
    camera.updateProjectionMatrix();
    controls.update();
}
export function createSceneControlHandler() {
    const tracking = createSceneTrackingHandler();
    const handle = async (scene: any, control: SceneControl) => {
        if (!scene.camera?.instance || !scene.controls?.instance)
            throw new Error('场景相机尚未就绪');
        if (!initialViews.has(scene))
            initialViews.set(scene, cameraSnapshot(scene));
        const components = componentsOf(scene);
        tracking.sync(components);
        if (control.type === 'inspect') {
            const snapshot: SceneSnapshot = {
                features: components.map(item => ({ ref: refOf(item), name: item.name, type: typeOf(item), visible: item.visible !== false, canFocus: Boolean(item.componentScene?.children?.length || item.children?.length) })),
                views: savedViews(scene).map(view => ({ ref: String(view.id || view.name), name: String(view.name || view.id) })),
                tours: components.filter(item => typeOf(item) === 'CameraTour').map(item => ({ ref: refOf(item), name: item.name, playing: Boolean(item.isTouring), paused: Boolean(item.isPaused) })),
                buildings: components.filter(item => typeOf(item) === 'ExplodedView').map(item => ({ ref: refOf(item), name: item.name, exploded: item.currentState === 'exploded', floors: floorSnapshot(item) })),
                legends: sceneLegends(components),
                entitySources: sceneEntitySources(scene),
                timeSources: components.filter(item => typeof item.showHistoricalSnapshot === 'function' && typeof item.resumeLive === 'function' && typeof item.getTimeState === 'function').map(item => ({ ref: refOf(item), name: item.name, maxEntities: item.config.maxEntities, ...item.getTimeState() })),
                patrols: components.filter(item => typeOf(item) === 'InspectionPatrol').map(item => { const state = item.getStatus(); return { ref: refOf(item), name: item.name, ready: item.totalDistance > 0, isPlaying: state.isPlaying, isPaused: state.isPaused, isInspecting: state.isInspecting, progress: state.progress, routePoints: item.config.points.length, inspectionPoints: state.inspectionPointCount }; }),
                trackers: components.filter(item => typeOf(item) === 'RealtimeEntityTracker').map(item => ({ ref: refOf(item), name: item.name, following: item.getRuntimeFollowState?.().entityId ?? (item.config.follow?.enabled ? String(item.config.follow.entityId) : null), owner: tracking.owner(item), entities: item.entities.size })),
                cameras: components.filter(item => typeOf(item) === 'CameraPointManager').map(item => ({ ref: refOf(item), name: item.name, points: item.getPoints().length })),
            };
            return snapshot;
        }
        if (control.type === 'overview') {
            applyView(scene, initialViews.get(scene));
            return null;
        }
        if (control.type === 'view') {
            const view = unique(savedViews(scene), item => [String(item.id), item.name].includes(control.ref), '保存视角');
            applyView(scene, view);
            return null;
        }
        const component = unique(components, item => [refOf(item), item.name].includes(control.ref), '场景对象');
        if (control.type === 'tracking')
            return tracking.execute(component, control);
        if (control.type === 'patrol') {
            if (typeOf(component) !== 'InspectionPatrol' || !['start', 'pause', 'resume', 'stop'].includes(control.action))
                throw new Error('不支持的巡检播放操作');
            if (control.action !== 'stop' && !(component.totalDistance > 0))
                throw new Error('巡检路线尚未就绪');
            const result = await component[control.action]();
            if (result === false || result?.success === false)
                throw new Error(result?.message || '当前巡检状态不支持该操作');
            return component.getStatus();
        }
        if (control.type === 'entity') {
            await selectSceneEntity(scene, component, control.entityRef, control.focus);
            return { featureRef: refOf(component), entityRef: control.entityRef };
        }
        if (control.type === 'time') {
            if (typeof component.showHistoricalSnapshot !== 'function' || typeof component.resumeLive !== 'function')
                throw new Error('目标没有历史快照适配能力');
            if (control.action === 'history')
                return component.showHistoricalSnapshot(control.owner, control.at, control.entities);
            if (control.action === 'live')
                return component.resumeLive(control.owner);
            throw new Error('不支持的时间操作');
        }
        if (control.type === 'legend') {
            if (typeOf(component) !== 'PointTypeMarkerManager')
                throw new Error('当前图例不支持按类别过滤');
            unique(component.config.types || [], (item: any) => String(item.id) === control.categoryRef, '点位类别');
            const result = await component.setTypeVisible(control.categoryRef, control.visible);
            if (result?.success === false)
                throw new Error(result.message || '类别显隐失败');
            return null;
        }
        if (control.type === 'building' || control.type === 'floor' || control.type === 'floorVisibility') {
            if (typeOf(component) !== 'ExplodedView')
                throw new Error('目标不支持结构化楼层控制');
            if (control.type === 'building') {
                if (control.action === 'explode' || control.action === 'reset') {
                    if (!component.getFloorIndices().length)
                        throw new Error('尚未加载可控制的楼层');
                    await component[control.action === 'explode' ? 'start' : 'reset']();
                }
                else if (control.action === 'prepare') {
                    if (component.currentState !== 'normal')
                        throw new Error('请先恢复楼层原位，再同步楼层映射');
                    component.deselectFloor();
                    component.initializeFloors();
                }
                else if (control.action === 'clear')
                    component.deselectFloor();
                else if (control.action === 'showAll')
                    for (const floor of component.getFloorIndices())
                        component.setFloorVisible(floor, true);
                else
                    throw new Error('不支持的楼栋操作');
            }
            else {
                if (!component.getFloorIndices().map(String).includes(control.floorRef))
                    throw new Error('目标楼层尚未加载或已移除');
                if (control.type === 'floorVisibility')
                    component.setFloorVisible(control.floorRef, control.visible);
                else {
                    if (control.action !== 'select' && control.action !== 'isolate')
                        throw new Error('不支持的楼层操作');
                    if (control.action === 'isolate')
                        for (const floor of component.getFloorIndices())
                            component.setFloorVisible(floor, String(floor) === control.floorRef);
                    component.selectFloor(control.floorRef);
                }
            }
            return null;
        }
        if (control.type === 'visibility') {
            component.setVisible(control.visible);
            return null;
        }
        if (control.type === 'tour') {
            if (typeOf(component) !== 'CameraTour')
                throw new Error('所选对象不是巡游组件');
            const result = await component[control.action]();
            if (result === false || result?.success === false)
                throw new Error(result?.message || '当前巡游状态不支持该操作');
            return null;
        }
        if (control.type !== 'focus')
            throw new Error('不支持的场景控制操作');
        const bounds = new Box3().setFromObject(component.componentScene || component);
        if (bounds.isEmpty())
            throw new Error('对象没有可定位的几何范围');
        const center = bounds.getCenter(new Vector3());
        const camera = scene.camera.instance;
        const controls = scene.controls.instance;
        const size = Math.max(bounds.getSize(new Vector3()).length(), .01);
        const direction = camera.position.clone().sub(controls.target).normalize();
        if (!direction.lengthSq())
            direction.set(1, 1, 1).normalize();
        const distance = camera.isPerspectiveCamera ? size / (2 * Math.tan(camera.fov * Math.PI / 360)) * 1.2 : size * 2;
        camera.position.copy(center.clone().addScaledVector(direction, distance));
        if (camera.isOrthographicCamera)
            camera.zoom = Math.min(camera.right - camera.left, camera.top - camera.bottom) / (size * 1.2);
        controls.target.copy(center);
        camera.updateProjectionMatrix();
        controls.update();
        return null;
    };
    return Object.assign(handle, { dispose: tracking.dispose, retainTracking: tracking.retain });
}
