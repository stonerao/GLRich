import { sceneComponentType, sceneFeatureRef } from '../scene-adapter';
import { cameraVideoProtocol } from './camera-protocol';

export interface CameraSource {
    ref: string; name: string; deviceCode: string; area: string; source: 'demo' | 'planned' | 'formal'; position: number[]; range: number; linkedEntityIds: string[]; featureRef: string;
    url: string; poster?: string; protocol: string; configuredStatus: string; connection: 'online' | 'offline' | 'unknown'; updatedAt: number | null;
    alarms: { id: string; message: string; entityId?: string }[] | null; alarmsUpdatedAt: number | null;
}
export const sourceLabels = { demo: '模拟点位', planned: '规划点位', formal: '正式配置' };
export const connectionLabels = { online: '在线', offline: '离线', unknown: '未知' };

// 认证只供播放使用，不进入摄像头目录和联动数据。
const playbackAuth = new WeakMap<CameraSource, unknown>();
export const cameraPlaybackAuth = (source: CameraSource) => playbackAuth.get(source);

export function readCameraSources(scene: any, options: { includePoster?: boolean; includePlaybackAuth?: boolean } = {}): CameraSource[] {
    const runtime = scene?.getRuntimeService('industrial'), session = runtime?.getSessionSnapshot();
    if (!session || !runtime.profile) throw Error('工业相机会话尚未就绪');
    const sources = new Map<string, CameraSource>();
    const add = (raw: any, featureRef: string) => {
        const source = raw.source === 'demo' ? 'demo' : raw.planned ? 'planned' : 'formal', position = Array.isArray(raw.position) ? raw.position : [raw.position?.x, raw.position?.y, raw.position?.z];
        if (!position.every(Number.isFinite)) throw Error('摄像头来源缺少有效坐标');
        const live = raw.runtimeState, now = session.serverNowMs, fresh = live?.updatedAt > now - 60000 && live.updatedAt <= now, alarmFresh = live?.alarmsUpdatedAt > now - 60000 && live.alarmsUpdatedAt <= now;
        const ref = String(raw.id || raw.cameraIndexCode), url = String(raw.videoUrl ?? raw.streamUrl ?? raw.video?.url ?? '').trim(), existing = sources.get(ref);
        if (existing?.featureRef && featureRef) throw Error('摄像头引用在场景点位中重复：' + ref);
        const camera: CameraSource = { ref, name: raw.name, deviceCode: String(raw.deviceCode || raw.cameraIndexCode || ref), area: raw.area || '', source, position, range: raw.range ?? 35,
            linkedEntityIds: raw.linkedEntityIds || [], featureRef, url: source === 'demo' ? '' : url,
            ...(options.includePoster && source !== 'demo' && typeof raw.video?.poster === 'string' ? { poster: raw.video.poster.trim() } : {}),
            protocol: source === 'demo' ? 'simulation' : cameraVideoProtocol(url, raw.videoFormat || raw.video?.format),
            configuredStatus: raw.status || 'unknown', connection: raw.status === 'offline' ? 'offline' : fresh && ['online', 'offline'].includes(live.connection) ? live.connection : 'unknown',
            updatedAt: fresh ? live.updatedAt : null, alarmsUpdatedAt: alarmFresh ? live.alarmsUpdatedAt : null,
            alarms: alarmFresh && Array.isArray(live.alarms) ? live.alarms.filter((item: any) => item.active !== false).map((item: any) => ({ id: item.id, message: item.message, entityId: item.entityId })) : null };
        if (options.includePlaybackAuth && source !== 'demo' && raw.video?.auth !== undefined) playbackAuth.set(camera, structuredClone(raw.video.auth));
        sources.set(ref, camera);
    };
    for (const point of runtime.profile.cameraSources || []) add(point, '');
    for (const manager of [...(scene.componentManager?.components || scene.components || new Map()).values()] as any[]) if (sceneComponentType(manager) === 'CameraPointManager') for (const point of manager.getPoints()) add(point, sceneFeatureRef(manager));
    return [...sources.values()];
}
