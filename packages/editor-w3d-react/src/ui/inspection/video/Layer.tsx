import { useCallback, useEffect, useState } from 'react';
import { asRecord, type Config } from '../../../core/index.js';
import type { VideoSource } from '../../video/source.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { CameraVideo, type VideoRequest } from '../../camera/Video.js';
import { inspectionFeed, stackInspectionFeeds, type InspectionFeed } from './data.js';

interface FeedRecord { instance: VideoRequest['owner']; off: (() => void)[]; feed: InspectionFeed | null }
const statusEvents = { patrolStart: '巡检中', patrolResume: '巡检中', patrolPause: '已暂停', patrolStop: '已停止', inspectionStart: '检测中', inspectionComplete: '检测完成' };
export function InspectionVideoLayer({ session, runtime }: { session: VideoSource; runtime: W3DRuntime | null }) {
    const [feeds, setFeeds] = useState<InspectionFeed[]>([]), [close, setClose] = useState<(id: string) => void>(() => () => {}), [heights, setHeights] = useState<Record<string, number>>({});
    const reportHeight = useCallback((id: string, height: number) => setHeights(previous => previous[id] === height ? previous : { ...previous, [id]: height }), []);
    useEffect(() => {
        let active = true;
        const records = new Map<string, FeedRecord>(), closed = new Set<string>();
        const component = (id: string) => session.getSnapshot().document.components.find(item => item.id === id && item.type === 'InspectionPatrol');
        const publish = () => { if (active) setFeeds(stackInspectionFeeds(session.getSnapshot().document.components.flatMap(item => records.get(item.id)?.feed || []))); };
        const detach = (record: FeedRecord) => { for (const off of record.off) off(); };
        const attach = (id: string, record: FeedRecord) => {
            const on = (event: string, handler: (payload: unknown) => void) => { record.instance.on(event, handler); record.off.push(() => record.instance.off(event, handler)); };
            const current = () => active && records.get(id) === record ? component(id) : undefined;
            on('videoOpen', value => { const item = current(); if (!item) return; closed.delete(id); record.feed = inspectionFeed(item, record.instance, asRecord(value), record.feed); publish(); });
            on('videoClose', () => { if (!current()) return; closed.add(id); record.feed = null; publish(); });
            for (const [event, status] of Object.entries(statusEvents)) on(event, value => { const item = current(); if (!item || !record.feed) return; const payload: Config = asRecord(value); record.feed = inspectionFeed(item, record.instance, { ...payload, status, point: payload.point || null, result: payload.result ?? '' }, record.feed); publish(); });
        };
        const sync = () => {
            if (!active) return;
            const items = session.getSnapshot().document.components.filter(item => item.type === 'InspectionPatrol'), scene = runtime?.getScene();
            for (const [id, record] of records) if (!items.some(item => item.id === id && scene?.componentManager.get(item.name) === record.instance as unknown)) { detach(record); records.delete(id); if (!items.some(item => item.id === id)) closed.delete(id); }
            for (const item of items) {
                const instance = scene?.componentManager.get(item.name) as unknown as VideoRequest['owner'] | null; if (!instance) continue;
                let record = records.get(item.id); if (!record) { record = { instance, off: [], feed: null }; records.set(item.id, record); attach(item.id, record); }
                const video = asRecord(item.config.video), shouldShow = video.enabled !== false && video.openOnStart !== false && video.url;
                if (shouldShow && !closed.has(item.id)) record.feed = inspectionFeed(item, instance, {}, record.feed);
                else if (!shouldShow) record.feed = null;
            }
            publish();
        };
        setFeeds([]); setHeights({}); setClose(() => (id: string) => { closed.add(id); const record = records.get(id); if (record) record.feed = null; publish(); });
        sync(); const stopSession = session.subscribe(sync), stopRuntime = runtime?.getScene()?.getRuntimeService('readiness').subscribe(sync); void runtime?.ready.then(sync).catch(() => {});
        return () => { active = false; stopSession(); stopRuntime?.(); for (const record of records.values()) detach(record); records.clear(); closed.clear(); };
    }, [session, runtime]);
    return <>{stackInspectionFeeds(feeds, heights).map(feed => <InspectionVideo key={feed.componentId} feed={feed} close={close} reportHeight={reportHeight} />)}</>;
}
function InspectionVideo({ feed, close, reportHeight }: { feed: InspectionFeed; close(id: string): void; reportHeight(id: string, height: number): void }) {
    const measure = useCallback((height: number) => reportHeight(feed.componentId, height), [feed.componentId, reportHeight]);
    return <CameraVideo request={feed} onClose={() => close(feed.componentId)} onSize={measure} />;
}
