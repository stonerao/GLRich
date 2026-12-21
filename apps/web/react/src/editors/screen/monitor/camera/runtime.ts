import { cameraAssociatedObjects, nearbyCameraSelection } from '@w3d/industrial';
import { readCameraSources } from '../video/source';
import { sceneComponentType, sceneFeatureRef, selectSceneEntity } from '../scene-adapter';
import type { IndustrialHostState } from '../../w3d/industrial/model';
import type { CameraObject, CameraSnapshot } from './model';

export type CameraBrowserCommand = { action: 'snapshot' } | { action: 'focus'; cameraRef: string; featureRef: string } | { action: 'nearby'; entityRef: string; currentRef: string; manualRef: string };
export function cameraSnapshot(scene: any, context: IndustrialHostState): CameraSnapshot {
    const runtime = scene?.getRuntimeService('industrial'), session = runtime?.getSessionSnapshot();
    if (!session || context.phase !== 'ready') throw Error(context.message || '工业相机会话尚未就绪');
    const objects = (runtime.getStatus()?.objects || []) as CameraObject[];
    const sources = readCameraSources(scene).map(point => ({ ...point, associatedObjectRefs: cameraAssociatedObjects(point, objects).map(object => object.id) }));
    return { context, serverNowMs: session.serverNowMs, configVersion: runtime.config.configVersion, sources, objects };
}
export async function executeCameraBrowser(scene: any, context: IndustrialHostState, command: CameraBrowserCommand) {
    const snapshot = cameraSnapshot(scene, context);
    if (command.action === 'snapshot') return snapshot;
    if (command.action === 'nearby') {
        const matches = snapshot.objects.filter(object => [object.id, object.entityId].includes(command.entityRef));
        if (matches.length !== 1) throw Error('巡视对象引用不存在或不唯一');
        return nearbyCameraSelection(matches[0], snapshot.sources, command.currentRef, command.manualRef);
    }
    const point = snapshot.sources.find(item => item.ref === command.cameraRef && item.featureRef === command.featureRef);
    if (!point?.featureRef) throw Error('摄像头没有唯一已注册三维点位');
    const matches = [...(scene.componentManager?.components || scene.components).values()].filter((item: any) => sceneComponentType(item) === 'CameraPointManager' && sceneFeatureRef(item) === point.featureRef);
    if (matches.length !== 1) throw Error('摄像头组件引用不唯一');
    await selectSceneEntity(scene, matches[0], point.ref, true);
    return { selected: point.ref };
}
