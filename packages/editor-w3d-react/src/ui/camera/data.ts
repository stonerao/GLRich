import { cameraPointIdentity, createCameraPoint } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export const records = (value: unknown): Config[] => Array.isArray(value) ? value as Config[] : [];
export const formats = [['mp4', 'MP4'], ['flv', 'FLV'], ['ws-flv', 'WS-FLV'], ['hls', 'HLS / M3U8'], ['rtsp', 'RTSP'], ['rtmp', 'RTMP'], ['webrtc', 'WebRTC']] as const;
export const vendors = [['generic', '通用'], ['hikvision', '海康威视'], ['dahua', '大华'], ['uniview', '宇视'], ['huawei', '华为'], ['tiandy', '天地伟业'], ['custom', '自定义']] as const;
export const presets = [['dark', '深色监控'], ['light', '浅色面板'], ['glass', '玻璃拟态'], ['security', '安防绿']] as const;
export const placements = [['center', '屏幕中间'], ['cursor', '鼠标当前位置'], ['fixed', '固定位置']] as const;
export const cameraEventDraft = (config: Config): Config => mergeConfig({ eventConfig: { click: { enabled: true, action: 'openVideo' }, dblclick: { enabled: false, action: 'openVideo' } }, videoModalStyle: { preset: 'dark', placement: 'center', width: 920, height: 0, left: 120, top: 120 } }, { eventConfig: asRecord(config.eventConfig), videoModalStyle: asRecord(config.videoModalStyle) });
export const vector = (value: unknown, fallback = [0, 0, 0]): number[] => Array.isArray(value) ? fallback.map((n, i) => Number(value[i] ?? n)) : fallback.map((n, i) => Number(asRecord(value)[['x', 'y', 'z'][i]] ?? n));
export function vectorAxis(value: unknown, axis: number, next: number, fallback = [0, 0, 0]): unknown {
    if (Array.isArray(value)) return value.map((number, index) => index === axis ? next : number);
    if (value && typeof value === 'object') return { ...asRecord(value), [['x', 'y', 'z'][axis]]: next };
    const result = [...fallback]; result[axis] = next; return result;
}
export function videoFormat(url: string): string { const text = url.trim().toLowerCase(), path = text.split(/[?#]/)[0]; if (text.startsWith('rtsp:')) return 'rtsp'; if (text.startsWith('rtmp:')) return 'rtmp'; if (text.startsWith('webrtc:')) return 'webrtc'; if (path.endsWith('.mp4')) return 'mp4'; if (path.endsWith('.flv')) return 'flv'; if (path.endsWith('.m3u8')) return 'hls'; if (path.endsWith('.webm')) return 'webm'; if (/\.(ogg|ogv)$/.test(path)) return 'ogg'; return ''; }
export function pointDraft(raw: Config, index: number): Config {
    const video = asRecord(raw.video), url = String(raw.videoUrl ?? raw.streamUrl ?? raw.stream_url ?? raw.video_url ?? raw.rtspUrl ?? video.url ?? ''), format = String(raw.videoFormat ?? video.format ?? 'hls');
    return { ...structuredClone(raw), id: raw.id ?? cameraPointIdentity(raw, index), name: raw.name ?? '摄像头点位' + (index + 1), position: structuredClone(raw.position ?? [0, 0, 0]), type: raw.type ?? raw.typeId ?? 'default', vendor: raw.vendor ?? 'generic', videoUrl: url, videoFormat: format === 'hls' || format === 'm3u8' ? videoFormat(url) || 'hls' : format, videoInfo: structuredClone(raw.videoInfo ?? asRecord(raw.data).videoInfo ?? []) };
}
export function newCameraPoint(config: Config, position = [0, 0, 0]): Config {
    const points = records(config.points), names = new Set(points.map(point => String(point.name).toLowerCase())); let number = points.length + 1; while (names.has('摄像头点位' + number)) number++;
    const common = { id: crypto.randomUUID(), name: '摄像头点位' + number, vendor: 'generic', videoUrl: '', videoFormat: 'hls', videoInfo: [] };
    return asRecord(config.industrial).enabled ? createCameraPoint(position, { ...common, deviceCode: 'CAM-' + crypto.randomUUID(), plan: { sheetId: records(asRecord(config.cad).sheets)[0]?.id || '', sourceHash: asRecord(config.cad).sourceHash || '' } }) : { ...common, type: styles(config)[0]?.id || 'default', position };
}
export function changePoint(point: Config, path: string, value: unknown, industrial: boolean): Config {
    const next = { ...point, [path]: value };
    if (industrial && ['baseY', 'mountHeight'].includes(path)) next.position = vectorAxis(point.position, 1, Number(next.baseY) + Number(next.mountHeight));
    if (path === 'videoUrl') { if (industrial) next.streamUrl = value; const inferred = videoFormat(String(value)); if (inferred && (!point.videoFormat || point.videoFormat === 'hls')) next.videoFormat = inferred; }
    return next;
}
export function movePoint(point: Config, axis: number, value: number, industrial: boolean): Config { return { ...point, position: vectorAxis(point.position, axis, value), ...(industrial && axis === 1 ? { baseY: value - Number(point.mountHeight) } : {}) }; }
export function cameraTarget(session: W3DSession, runtime: W3DRuntime | null, id: string): W3DComponent {
    const component = session.getSnapshot().document.components.find(item => item.id === id);
    if (!component) throw new Error('摄像头组件已移除');
    const instance = runtime?.getScene()?.componentManager.get(component.name) as unknown as { getPointWorkspace?(): { owner?: string } } | null;
    if (asRecord(component.config.industrial).enabled && !instance) throw new Error('工业点位实例尚未就绪');
    if (instance?.getPointWorkspace?.().owner) throw new Error('CAD 草稿正在编辑，请先在该工作区保存或放弃');
    return component;
}
export interface CameraStyle { id: string; value: Config }
export function styles(config: Config): CameraStyle[] {
    const map = new Map<string, Config>(); records(config.types).forEach((value, index) => map.set(String(value.id ?? value.type ?? value.typeId ?? (index ? 'type_' + (index + 1) : 'default')), value));
    Object.entries(asRecord(config.typeStyles)).forEach(([key, value]) => map.set(String(asRecord(value).id ?? key), asRecord(value)));
    return [...map].map(([id, value]) => ({ id, value }));
}
export function styleDraft(value: Config, id: string): Config {
    return mergeConfig({ id, name: id === 'default' ? '默认样式' : id, image: { enabled: false, url: '', renderMode: 'sprite', size: 1, center: [0.5, 0], offset: [0, 0, 0] }, model: { enabled: false, url: '', fitSize: 1, scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0] }, label: { enabled: value.showName === true, usePointName: true, text: '', offset: [0, 1.2, 0] } }, structuredClone(value));
}
