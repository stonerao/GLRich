import { useEffect, useRef, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { usePageAssetScope } from '../../../../api/assets/provider';
import { usePageControlContext, useComponentEvent } from '../../data/provider';
import { useVideoScene, useVideoSceneReadiness } from '../../monitor/video/scene';
import { useEmbeddedScenes } from '../../w3d/scope';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import type { SceneProjectSource } from '../../w3d/source-model';
import type { ScreenRendererProps } from '../../types';
import { planToScene, projectToPlan, type FloorPlan, type FloorPlanOption, type PlanPoint } from '../model';
import type { CadLine } from '../Surface';
import { createPointPersistence } from './persistence';
import { resolvePointTarget, type PointReview, type PointWorkspace, type SurfaceHit } from './runtime';

export function usePoints(props: ScreenRendererProps) {
    const option = props.component.option as unknown as FloorPlanOption, context = usePageControlContext(), scene = useVideoScene(option.sceneRef), assets = usePageAssetScope(), events = useComponentEvent(props.component), visible = usePageVisibility(), actor = readToken();
    const scenes = useEmbeddedScenes();
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const authored = readiness?.authored === true, hasReadiness = Boolean(readiness);
    const { shareCode, releaseId, readOnlySnapshot } = context?.identity || {};
    const enabled = events.enabled && !props.previewing && option.dataMode !== 'sample' && (!props.editing || Boolean(props.interacting));
    const [owner] = useState(() => `cad:${props.component.id}:${crypto.randomUUID()}`), [state, setState] = useState<PointWorkspace | null>(null), [editable, setEditable] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [geometry, setGeometry] = useState<CadLine[]>([]), [surfaces, setSurfaces] = useState<SurfaceHit[]>([]), [review, setReview] = useState<PointReview[] | null>(null), [inputDirty, setInputDirty] = useState(false), [version, reconnect] = useState(0);
    const [sheetId, setSheetId] = useState(''), [search, setSearch] = useState(''), [status, setStatus] = useState('all'), [hiddenLayers, setHiddenLayers] = useState<string[]>([]);
    const targetKey = JSON.stringify([scene.target?.id, option.featureRef, fingerprint, authored, scene.target?.option.enablePointEditing, scene.target?.option.readonly, shareCode, releaseId, readOnlySnapshot, actor]), latest = useRef({ state, inputDirty, targetKey, enabled, actor }); latest.current = { state, inputDirty, targetKey, enabled, actor };
    const owned = useRef<{ key: string; runtime: NonNullable<typeof scene.runtime>; instance: unknown; target: ReturnType<typeof resolvePointTarget>; valid: () => void; persistence: Awaited<ReturnType<typeof createPointPersistence>>; editable: boolean } | null>(null), pending = useRef(false);
    const dirty = Boolean(state?.dirty || inputDirty), dirtyRef = useRef(dirty); dirtyRef.current = dirty;
    const leases = useRef(0);
    useEffect(() => { leases.current++; return () => { leases.current--; queueMicrotask(() => { const held = owned.current; if (!leases.current && held && !dirtyRef.current && held.target.getPointWorkspace().owner === owner) void held.target.discardPointEdit(owner).catch(() => {}); }); }; }, [owner]);
    useEffect(() => {
        if (!enabled || !scene.runtime || !scene.target || !scenes || !hasReadiness) { setEditable(false); return; }
        if (dirtyRef.current && owned.current && (owned.current.key !== targetKey || owned.current.runtime !== scene.runtime || owned.current.instance !== scene.runtime.getScene())) { setEditable(false); setError('场景、身份或权限已变化；旧草稿保留，请导出 JSON 备份或明确放弃后重新读取'); return; }
        const runtime = scene.runtime, sceneComponent = scene.target, abort = new AbortController(); let instance: unknown = null, disposed = false; const stops: (() => void)[] = [];
        const valid = () => {
            const current = scenes.readiness(sceneComponent.id);
            if (disposed || latest.current.targetKey !== targetKey || !latest.current.enabled || readToken() !== actor ||
                scenes.paused(sceneComponent.id) || scenes.runtime(sceneComponent.id) !== runtime || runtime.getScene() !== instance ||
                current?.fingerprint !== fingerprint || current.authored !== authored || !current.ready())
                throw Error('点位场景、页面或登录身份已变化，请处理旧草稿后重新读取');
        };
        const connect = async () => {
            try {
                await wait(abort.signal); instance = runtime.getScene(); valid();
                const target = resolvePointTarget(instance, option.featureRef), source = sceneComponent.option.projectSource as SceneProjectSource | undefined;
                setState(target.getPointWorkspace());
                const allow = authored && sceneComponent.option.enablePointEditing === true && sceneComponent.option.readonly !== true && !shareCode && !releaseId && !readOnlySnapshot;
                const persistence = allow ? await createPointPersistence(source || null, context?.session, sceneComponent.id, valid, abort.signal) : null; valid();
                if (persistence) {
                    const references = (record(sceneComponent.option.projectData).components as DataRecord[] || []).filter(item => item.type === 'CameraPointManager' && [record(item.config).id, item.id, item.name].includes(String(record(record(target).config).id || record(target).name)));
                    if (references.length !== 1 || JSON.stringify(record(references[0].config).points || []) !== JSON.stringify(record(record(target).config).points || [])) throw Error('当前运行点位与源三维快照不同，请先核对场景来源');
                }
                const writable = Boolean(persistence && target.getPointWorkspace().enabled), current = writable ? target.beginPointEdit(owner) : target.getPointWorkspace();
                owned.current = { key: targetKey, runtime, instance, target, valid, persistence, editable: writable }; setState(current); setEditable(writable); setError(''); setSurfaces([]); setGeometry([]);
                for (const event of ['pointDraftChanged', 'cameraPointSelection', 'pointInstallationSurfaces']) {
                    const callback = (value: PointWorkspace | { owner: string; surfaces: SurfaceHit[] }) => { if (disposed) return; if ('surfaces' in value) { if (value.owner === owner) setSurfaces(value.surfaces); } else if (event === 'cameraPointSelection' && latest.current.inputDirty) setError('属性输入尚未应用，请先应用属性或放弃修改'); else setState(value); };
                    target.on(event, callback); stops.push(() => target.off(event, callback));
                }
                if (current.cad.geometryUrl && assets) {
                    const resolver = assets.resolver.fork(); stops.push(() => resolver.dispose());
                    const data: unknown = await (await resolver.fetch(current.cad.geometryUrl)).json(); valid();
                    if (!Array.isArray(data) || data.some(line => !Array.isArray(line.a) || !Array.isArray(line.b) || ![...line.a, ...line.b].every(Number.isFinite))) throw Error('CAD 几何格式无效');
                    setGeometry(data);
                }
            } catch (reason) { if (!disposed) { setEditable(false); setError(reason instanceof Error ? reason.message : '点位工作区读取失败'); } }
        };
        void connect();
        return () => { disposed = true; abort.abort(); stops.forEach(stop => stop()); };
    }, [targetKey, scene.runtime, scenes, hasReadiness, enabled, version, context?.scope, assets]);
    useControlClock(Boolean(enabled && scene.runtime && visible), 1500, () => {
        const value = owned.current; if (!value || pending.current) return;
        try { value.valid(); const target = resolvePointTarget(scene.runtime?.getScene(), option.featureRef); if (target !== value.target) { if (dirtyRef.current) { setEditable(false); setError('场景点位实例已替换，旧草稿保留，请先备份'); } else reconnect(v => v + 1); } } catch { if (dirtyRef.current) setEditable(false); else reconnect(v => v + 1); }
    });
    useEffect(() => { const beforeUnload = (event: BeforeUnloadEvent) => { if (dirtyRef.current) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', beforeUnload); return () => window.removeEventListener('beforeunload', beforeUnload); }, []);
    const run = async (action: 'apply' | 'undo' | 'redo' | 'discard' | 'save' | 'select' | 'surface' | 'focus' | 'import', extra: DataRecord = {}) => {
        if (pending.current) return false;
        const value = owned.current; if (!value) { setError('点位工作区尚未就绪'); return false; }
        pending.current = true; setBusy(true); setError('');
        try {
            value.valid(); if (!['select', 'focus', 'discard'].includes(action) && (!value.editable || !editable)) throw Error('当前场景为只读或缺少源项目写权限');
            let result: PointWorkspace | unknown;
            if (action === 'apply') result = await value.target.applyPointCommand(owner, extra);
            else if (action === 'undo') result = await value.target.undoPointEdit(owner);
            else if (action === 'redo') result = await value.target.redoPointEdit(owner);
            else if (action === 'discard') result = await value.target.discardPointEdit(owner);
            else if (action === 'save') { result = await value.target.savePointEdit(owner, patch => { value.valid(); return value.persistence!.save(option.featureRef || String(record(value.target).config && record(record(value.target).config).id || record(value.target).name), patch); }); const workspace = result as PointWorkspace; dirtyRef.current = false; setInputDirty(false); setState(workspace); workspace.receipt = await value.persistence!.finalize(workspace.receipt || {}); }
            else if (action === 'select') result = value.target.selectPoints(extra.ids as string[]);
            else if (action === 'surface') result = value.target.setPointSurfaceMode(owner, Boolean(extra.enabled));
            else if (action === 'focus') result = await value.target.focusPoint(String(extra.id));
            else result = await value.target.applyPointImport(owner, extra.review as PointReview[]);
            if (latest.current.targetKey !== value.key) return action === 'save';
            if (result && typeof result === 'object' && Array.isArray(record(result).points)) setState(result as PointWorkspace);
            if (record(result).receipt) setNotice(String(record(record(result).receipt).message || ''));
            return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '点位操作失败'); return false; }
        finally { pending.current = false; setBusy(false); }
    };
    const sheets = (state?.cad.sheets || []).map((sheet): FloorPlan => ({ ...sheet, imageUrl: sheet.imageUrl || sheet.svgUrl || '', resourceId: sheet.resourceId || '', width: sheet.bounds[2] - sheet.bounds[0], height: sheet.bounds[3] - sheet.bounds[1], calibration: { origin: [sheet.bounds[0], 0, sheet.bounds[1]], axisX: [1, 0, 0], axisY: [0, 0, 1] } })), floor = sheets.find(sheet => sheet.id === sheetId) || sheets[0];
    const points = (state?.points || []).filter(point => { if (!floor) return false; const [x, y] = projectToPlan(point.position, floor.calibration); return x >= 0 && y >= 0 && x <= floor.width && y <= floor.height && (status === 'all' || point.status === status) && `${point.name} ${point.deviceCode}`.toLowerCase().includes(search.trim().toLowerCase()); });
    const command = (value: DataRecord) => run('apply', value);
    const add = (point: PlanPoint) => floor ? command({ type: 'add', position: planToScene(point, floor.calibration), sheetId: floor.id }) : Promise.resolve(false);
    const move = (id: string, point: PlanPoint) => floor ? command({ type: 'move', id, position: planToScene(point, floor.calibration) }) : Promise.resolve(false);
    const exportFile = async (format: 'json' | 'dxf') => {
        try {
            const value = owned.current; if (!value) throw Error('点位工作区尚未就绪');
            const content = dirty && !editable && format === 'json' ? JSON.stringify({ version: 1, sourceHash: state?.cad.sourceHash, points: state?.points }, null, 2) : await value.target.exportPointFile(format);
            const url = URL.createObjectURL(new Blob([content], { type: format === 'json' ? 'application/json' : 'application/dxf' })), link = document.createElement('a'); link.href = url; link.download = `camera-points.${format}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (reason) { setError(reason instanceof Error ? reason.message : '导出失败'); }
    };
    const importFile = async (file: File) => { const value = owned.current; if (!value || !editable || pending.current) return; pending.current = true; setBusy(true); try { const text = await file.text(); value.valid(); setReview(value.target.preparePointImport(owner, text, file.name.toLowerCase().endsWith('.dxf') ? 'dxf' : 'json')); } catch (reason) { setError(reason instanceof Error ? reason.message : '导入失败'); } finally { pending.current = false; setBusy(false); } };
    const discardAndReconnect = async () => {
        if (pending.current) return false;
        pending.current = true; setBusy(true);
        try {
            const held = owned.current; if (held && held.target.getPointWorkspace().owner === owner) await held.target.discardPointEdit(owner);
            owned.current = null; dirtyRef.current = false; setState(null); setInputDirty(false); reconnect(v => v + 1); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '放弃草稿失败'); return false; }
        finally { pending.current = false; setBusy(false); }
    };
    return { state, editable, interactive: enabled, busy, error: error || (!enabled ? '审核和配置预览不操作真实点位工作区' : scene.message), notice, dirty, inputDirty, setInputDirty, sheets, floor, sheetId, setSheetId, search, setSearch, status, setStatus, geometry, layers: [...new Set(geometry.map(line => line.layer))], hiddenLayers, setHiddenLayers, points, selected: state?.selected.length === 1 ? state.points.find(point => point.id === state.selected[0]) : undefined, surfaces, review, setReview, run, command, add, move, exportFile, importFile, discardAndReconnect, reconnect: () => reconnect(v => v + 1) };
}
