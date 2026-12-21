import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, useOverlayDepth, usePortalContainer } from '@w3d/ui';
import { createPortal } from 'react-dom';
import { asRecord, type Config } from '../../core/index.js';
import type { VideoSource } from '../video/source.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { CameraPlayback } from './Playback.js';
import { infoRows } from './Fields.js';
import { cameraEventDraft, videoFormat } from './data.js';
import { cameraPointIdentity } from '@w3d/components/catalog';
import { records } from './data.js';

export interface VideoRequest { componentId: string; owner: CameraEvents; payload: Config; style: Config; backdrop?: boolean }
export interface CameraVideoOpenRequest { featureRef: string; entityRef: string }
interface CameraEvents { on(name: string, callback: (payload: unknown) => void): unknown; off(name: string, callback: (payload: unknown) => void): unknown }
const moveKeys: Record<string, number[]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
export function CameraVideoLayer({ session, runtime, onVideoRequest }: { session: VideoSource; runtime: W3DRuntime | null; onVideoRequest?: (request: CameraVideoOpenRequest) => boolean }) {
    const [request, setRequest] = useState<VideoRequest | null>(null);
    const videoHandler = useRef(onVideoRequest); videoHandler.current = onVideoRequest;
    useEffect(() => {
        let active = true;
        const attached = new Map<CameraEvents, { componentId: string; click(payload: unknown): void; double(payload: unknown): void; timer?: ReturnType<typeof setTimeout> }>();
        const open = (id: string, payload: unknown, trigger: string) => {
            if (!active) return;
            const component = session.getSnapshot().document.components.find(item => item.id === id); if (!component) return;
            const event = asRecord(asRecord(cameraEventDraft(component.config).eventConfig)[trigger]);
            if (event.enabled !== true || event.action !== 'openVideo') return;
            const data = asRecord(payload), point = asRecord(data.point);
            if (videoHandler.current?.({ featureRef: id, entityRef: String(data.pointId ?? point.id ?? '').trim() }) === true) return;
            const owner = runtime?.getScene()?.componentManager.get(component.name) as unknown as CameraEvents | null;
            if (owner && attached.has(owner)) setRequest({ componentId: id, owner, payload: asRecord(payload), style: asRecord(cameraEventDraft(component.config).videoModalStyle) });
        };
        const detach = (instance: CameraEvents) => { const binding = attached.get(instance); if (!binding) return; clearTimeout(binding.timer); instance.off('cameraPointClick', binding.click); instance.off('cameraPointDblClick', binding.double); attached.delete(instance); };
        const connect = () => {
            if (!active) return;
            const scene = runtime?.getScene(), components = session.getSnapshot().document.components.filter(item => item.type === 'CameraPointManager');
            for (const [instance, binding] of attached) if (!components.some(item => item.id === binding.componentId && scene?.componentManager.get(item.name) === instance as unknown)) detach(instance);
            for (const component of components) {
                const instance = scene?.componentManager.get(component.name) as unknown as CameraEvents | null; if (!instance || attached.has(instance)) continue;
                const binding = { componentId: component.id, timer: undefined as ReturnType<typeof setTimeout> | undefined, click: (payload: unknown) => { clearTimeout(binding.timer); const current = session.getSnapshot().document.components.find(item => item.id === component.id), both = asRecord(asRecord(current?.config.eventConfig).dblclick).enabled === true; if (both) binding.timer = setTimeout(() => open(component.id, payload, 'click'), 260); else open(component.id, payload, 'click'); }, double: (payload: unknown) => { clearTimeout(binding.timer); open(component.id, payload, 'dblclick'); } };
                attached.set(instance, binding); instance.on('cameraPointClick', binding.click); instance.on('cameraPointDblClick', binding.double);
            }
            setRequest(previous => previous && !components.some(item => item.id === previous.componentId && scene?.componentManager.get(item.name) === previous.owner as unknown && records(item.config.points).some((point, index) => cameraPointIdentity(point, index) === String(previous.payload.pointId ?? asRecord(previous.payload.point).id))) ? null : previous);
        };
        setRequest(null); connect(); const stop = runtime?.getScene()?.getRuntimeService('readiness').subscribe(connect), stopSession = session.subscribe(connect); void runtime?.ready.then(connect).catch(() => {});
        return () => { active = false; stop?.(); stopSession(); for (const instance of attached.keys()) detach(instance); };
    }, [session, runtime]);
    return request && <CameraVideo key={request.componentId + ':' + String(request.payload.pointId)} request={request} onClose={() => setRequest(null)} />;
}

export function CameraVideo({ request, onClose, onSize }: { request: VideoRequest; onClose(): void; onSize?(height: number): void }) {
    const [, resize] = useState(0), portal = usePortalContainer(), depth = useOverlayDepth();
    const [panel, setPanel] = useState<HTMLDivElement | null>(null);
    useEffect(() => { if (!onSize || !panel) return; const measure = () => onSize(panel.getBoundingClientRect().height), observer = new ResizeObserver(measure); observer.observe(panel); measure(); return () => observer.disconnect(); }, [onSize, panel]);
    useEffect(() => { const changed = () => resize(value => value + 1); window.addEventListener('resize', changed); return () => window.removeEventListener('resize', changed); }, []);
    const point = asRecord(request.payload.point), source = asRecord(point.video || request.payload.video), style = request.style, rawEvent = asRecord(request.payload.rawEvent), placement = String(style.placement || 'center'), title = String(source.title || point.name || '摄像头视频');
    const url = String(point.videoUrl || request.payload.videoUrl || source.url || ''), format = String(point.videoFormat || request.payload.videoFormat || source.format || videoFormat(url) || 'hls'), width = Math.min(Number(style.width || 920), window.innerWidth - 32), height = Number(style.height || 0), [position, setPosition] = useState<{ x: number; y: number } | null>(null), dragging = useRef<{ x: number; y: number; left: number; top: number; height: number } | null>(null);
    const initial = placement === 'cursor' ? { x: Number(rawEvent.clientX ?? 120), y: Number(rawEvent.clientY ?? 120) } : placement === 'fixed' ? { x: Number(style.left ?? 120), y: Number(style.top ?? 120) } : null;
    const corner = !position && ['bottom-right', 'bottom-left', 'top-right', 'top-left'].includes(placement) ? {
        ...(placement.endsWith('right') ? { right: Math.max(8, Number(style.offsetX ?? 24)), left: 'auto' } : { left: Math.max(8, Number(style.offsetX ?? 24)), right: 'auto' }),
        ...(placement.startsWith('bottom') ? { bottom: Math.max(8, Number(style.offsetY ?? 24)) + Number(style.stackOffset ?? Number(style.stackIndex || 0) * ((height > 0 ? height : 236) + 132)), top: 'auto' } : { top: Math.max(8, Number(style.offsetY ?? 24)) + Number(style.stackOffset ?? Number(style.stackIndex || 0) * ((height > 0 ? height : 236) + 132)), bottom: 'auto' }), transform: 'none'
    } : null;
    const moved = position || initial, bounded = moved && { x: Math.max(8, Math.min(moved.x, window.innerWidth - width - 8)), y: Math.max(8, Math.min(moved.y, window.innerHeight - Math.min(height || 420, window.innerHeight - 32) - 8)) };
    return <Dialog open modal={false} onOpenChange={open => { if (!open) onClose(); }}><>{request.backdrop !== false && placement === 'center' && !position && createPortal(<button type="button" tabIndex={-1} aria-label="关闭视频背景" className="w3dr-camera-video-backdrop" style={{ zIndex: 'calc(var(--mogl-z-modal) + ' + depth * 10 + ')' }} onClick={onClose} />, portal || document.body)}<DialogContent aria-labelledby={undefined} aria-label={title} ref={setPanel} onInteractOutside={event => event.preventDefault()} className="w3dr-camera-video" data-preset={String(style.preset || 'dark')} description={'格式：' + format.toUpperCase() + ' · 厂商：' + String(point.vendor || request.payload.vendor || 'generic')} style={{ width, maxWidth: 'calc(100vw - 32px)', ...(bounded ? { left: bounded.x, top: bounded.y, transform: 'none' } : {}), ...(corner || {}) }} title={<Button size="sm" variant="ghost" aria-label="移动摄像头视频窗口" onPointerDown={event => { if (event.button !== 0) return; const rect = event.currentTarget.closest('.mogl-dialog')!.getBoundingClientRect(); dragging.current = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, height: rect.height }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { const drag = dragging.current; if (drag) setPosition({ x: Math.max(8, Math.min(drag.left + event.clientX - drag.x, window.innerWidth - width - 8)), y: Math.max(8, Math.min(drag.top + event.clientY - drag.y, window.innerHeight - drag.height - 8)) }); }} onPointerUp={() => { dragging.current = null; }} onPointerCancel={() => { dragging.current = null; }} onKeyDown={event => { const delta = moveKeys[event.key]; if (delta) { event.preventDefault(); const rect = event.currentTarget.closest('.mogl-dialog')!.getBoundingClientRect(); setPosition({ x: rect.left + delta[0], y: rect.top + delta[1] }); } }}>{title}</Button>}>
        <div style={{ height: height > 0 ? Math.min(height, window.innerHeight - 240) : undefined }}><CameraPlayback url={url} format={format} video={{ ...source, title }} /></div><dl className="w3dr-camera-video-info">{infoRows(point.videoInfo || request.payload.videoInfo).map((item, index) => <div key={index}><dt>{String(item.label ?? item.name ?? item.key ?? '信息' + (index + 1))}</dt><dd>{String(item.value ?? item.text ?? item.content ?? '')}</dd></div>)}</dl><div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭视频</Button></div>
    </DialogContent></></Dialog>;
}
