import { asRecord, type Config, type W3DComponent } from '../../../core/index.js';
import type { VideoRequest } from '../../camera/Video.js';

export interface InspectionFeed extends VideoRequest { status: string; point: Config; result: string }
const text = (value: unknown, fallback = '') => String(value ?? '').trim() || fallback;
const finite = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
export function inspectionResult(value: unknown): string { return value === null || value === undefined ? '检测完成' : typeof value === 'object' ? text(asRecord(value).message || asRecord(value).status, '检测完成') : String(value); }
export function inspectionFeed(component: W3DComponent, owner: VideoRequest['owner'], payload: Config = {}, previous?: InspectionFeed | null): InspectionFeed {
    const video = { ...asRecord(component.config.video), ...asRecord(payload.video) }, entity = text(payload.entityType || component.config.entityType, 'robot'), label = entity === 'drone' ? '无人机巡视' : '机器人巡检', status = text(payload.status, previous?.status || '巡检中'), point = payload.point === undefined ? previous?.point || {} : asRecord(payload.point), result = payload.result === undefined ? previous?.result || '' : inspectionResult(payload.result);
    const videoInfo = [{ label: '设备', value: label }, { label: '巡检状态', value: status }, ...(point.name ? [{ label: '当前检测点', value: text(point.name) }] : []), ...(result ? [{ label: '检测结果', value: result }] : [])];
    return { componentId: component.id, owner, status, point, result, backdrop: false,
        payload: { pointId: point.id, point: { name: text(video.title, label + '实时视频'), vendor: text(video.vendor, 'generic'), video: { ...video, url: text(video.url), autoplay: video.autoplay !== false, muted: video.muted !== false, controls: video.controls !== false, loop: video.loop !== false }, videoUrl: text(video.url), videoFormat: text(video.format, 'mp4'), videoInfo } },
        style: { preset: text(video.preset, 'security'), placement: text(video.position, 'bottom-right'), offsetX: Math.max(8, finite(video.offsetX, 24)), offsetY: Math.max(8, finite(video.offsetY, 24)), left: Math.max(0, finite(video.left, 120)), top: Math.max(0, finite(video.top, 120)), width: Math.max(320, finite(video.width, 420)), height: Math.max(180, finite(video.height, 236)) } };
}
export function stackInspectionFeeds(feeds: InspectionFeed[], heights: Record<string, number> = {}): InspectionFeed[] {
    const counts = new Map<string, number>();
    const offsets = new Map<string, number>();
    return feeds.map(feed => { const placement = String(feed.style.placement), stackIndex = placement === 'fixed' ? 0 : counts.get(placement) || 0, stackOffset = placement === 'fixed' ? 0 : offsets.get(placement) || 0; counts.set(placement, stackIndex + 1); offsets.set(placement, stackOffset + (heights[feed.componentId] || Number(feed.style.height) + 220) + 12); return { ...feed, style: { ...feed.style, stackIndex, stackOffset } }; });
}
