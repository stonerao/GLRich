import { useEffect, useId, useRef, useState } from 'react';
import type { FireDrill } from '@w3d/components/FireDrill';
import { applyPreviewCamera } from '../../host/runtime/camera.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { W3DComponent } from '../../core/types.js';
import { renderDrillMonitors, type DrillView } from './monitors.js';
import { downloadDrillReport, readDrillArchive, saveDrillArchive, type DrillReport } from './report.js';

type Device = { id: string; name: string; category: string; state: string };
type DrillSnapshot = {
    ready: boolean; error: string; elapsed: number; paused: boolean; stage: string; report: DrillReport | null; devices: Device[];
    smoke: string; video: string; roster: Array<{ id: string; role: string; state: string }>;
    appearance?: { floorSurfaces: number; mainPipeline: boolean }; appearanceError?: string;
};
const categories = [
    ['detection', '火灾探测'], ['alarm', '报警与通信'], ['lighting', '应急照明与疏散'],
    ['monitoring', '消防监测'], ['video', '视频与热成像'], ['control', '灭火与联动'],
];
const formatElapsed = (seconds: number) => Math.floor(seconds / 60).toString().padStart(2, '0')
    + ':' + (Math.floor(seconds) % 60).toString().padStart(2, '0');

export function FireDrillLayer({ runtime, components, preview }: { runtime: W3DRuntime | null; components: W3DComponent[]; preview?: boolean }) {
    const component = components.find(item => item.type === 'FireDrill' && item.visible && (!preview || item.previewVisible));
    if (!runtime || !component) return null;
    return <FireDrillPanel key={component.id} runtime={runtime} component={component} />;
}

function FireDrillPanel({ runtime, component }: { runtime: W3DRuntime; component: W3DComponent }) {
    const titleId = useId();
    const archiveKey = 'glrich-drill-archive:' + component.id;
    const [archive, setArchive] = useState(() => readDrillArchive(archiveKey));
    const [archiveId, setArchiveId] = useState('');
    const [open, setOpen] = useState(false), [state, setState] = useState<DrillSnapshot | null>(null);
    const [expansion, setExpansion] = useState<number | null>(null);
    const [cameraTitle, setCameraTitle] = useState('');
    const tiles = useRef<Array<HTMLCanvasElement | null>>([]);
    const scene = runtime.getScene();
    const drill = () => scene?.get(component.name) as FireDrill | null | undefined;
    const views = () => drill()?.getViews() as { monitors: DrillView[]; home: DrillView } | undefined;
    const update = () => setState(drill()?.getSnapshot() as DrillSnapshot | undefined ?? null);

    useEffect(() => {
        if (!open) return;
        const sync = () => setState((scene?.get(component.name) as FireDrill | undefined)?.getSnapshot() as DrillSnapshot | undefined ?? null);
        sync();
        const timer = window.setInterval(sync, 220);
        return () => window.clearInterval(timer);
    }, [open, scene, component.name]);

    const report = state?.report;
    const active = report?.outcome === '演练进行中';
    const monitorActive = Boolean(open && report && state && state.elapsed >= 2);
    useEffect(() => {
        if (!scene || !monitorActive) return;
        return renderDrillMonitors(scene.renderer.instance, scene.scene, () =>
            (scene.get(component.name) as FireDrill | undefined)?.getViews().monitors as DrillView[] || [], () => tiles.current);
    }, [scene, component.name, monitorActive]);

    const completedId = report && !active ? report.id : '';
    useEffect(() => {
        if (!completedId || !report || archive.some(item => item.id === completedId)) return;
        const next = [...archive, structuredClone(report)];
        setArchive(next);
        saveDrillArchive(archiveKey, next);
        setArchiveId(completedId);
    }, [archive, archiveKey, completedId, report]);

    const showCamera = (view: DrillView | undefined, caption = '') => {
        if (!view) return;
        applyPreviewCamera(runtime, { projection: 'perspective', position: view.position, lookAt: view.target, fov: view.fov || 53 });
        setCameraTitle(caption);
    };
    const start = () => {
        drill()?.start();
        setExpansion(null);
        showCamera(views()?.home);
        update();
    };
    const close = () => {
        drill()?.stop();
        update();
        setOpen(false);
        setExpansion(null);
        setCameraTitle('');
    };
    const selectedReport = archive.find(item => item.id === archiveId) || archive.at(-1);
    const cameras = views()?.monitors || [];

    return <>
        {!open && <button type="button" className="w3dr-fire-launch" onClick={() => { setOpen(true); update(); }}>火灾演练</button>}
        {open && <>
            {active && state && state.elapsed > 1 && state.elapsed < 3 && <div className="w3dr-fire-alert" aria-hidden="true" />}
            <section className="w3dr-fire-panel w3dr-fire-control" aria-labelledby={titleId}
                data-floor-surfaces={state?.appearance?.floorSurfaces} data-station-rendering={state?.appearance?.mainPipeline}>
                <header><h2 id={titleId}>火灾演练</h2><button type="button" onClick={close}>退出</button></header>
                <div className="w3dr-fire-content">
                    {!active && <button type="button" disabled={!state?.ready} onClick={start}>{report ? '重新演练' : '开始演练'}</button>}
                    {!state?.ready && <p role="status">{state?.error || '正在载入演练资源…'}</p>}
                    {state?.appearanceError && <p role="alert">{state.appearanceError}</p>}
                    {report && state && <>
                        <div className="w3dr-fire-stage"><strong role="status">{state.stage}</strong><time>{formatElapsed(state.elapsed)}</time>
                            {active && <button type="button" onClick={() => { if (state.paused) drill()?.resume(); else drill()?.pause(); update(); }}>{state.paused ? '继续' : '暂停'}</button>}
                        </div>
                        <div className="w3dr-fire-readings"><span>{state.smoke}</span><span>{state.video}</span><span>旅客已疏散 {report.evacuated}/{report.total}</span></div>
                        {state.roster.length > 0 && <ul className="w3dr-fire-roster" aria-label="人员处置进度">{state.roster.map(row =>
                            <li key={row.id}><span>{row.id} · {row.role}</span><span>{row.state}</span></li>)}</ul>}
                        <details><summary>设备联动回执 · 六类模拟</summary>
                            <div className="w3dr-fire-devices">{categories.map(([id, label]) => <section key={id}>
                                <h3>{label}</h3><ul>{state.devices.filter(device => device.category === id).map(device => <li key={device.id}><span>{device.name} · {device.id}</span><strong>{device.state}</strong></li>)}</ul>
                            </section>)}</div>
                        </details>
                        <h3>演练时间线</h3>
                        <ol className="w3dr-fire-log">{[...report.entries].reverse().map((entry, index) =>
                            <li key={report.entries.length - index}><time>{formatElapsed(entry.elapsed)}</time><span><b>{entry.actor}</b> {entry.action}</span></li>)}</ol>
                    </>}
                    {selectedReport && <div className="w3dr-fire-report"><select aria-label="演练记录" value={selectedReport.id} onChange={event => setArchiveId(event.target.value)}>
                        {archive.map(item => <option key={item.id} value={item.id}>{item.outcome} · {item.id}</option>)}</select>
                        <button type="button" onClick={() => downloadDrillReport(selectedReport)}>下载事件日志</button></div>}
                </div>
            </section>
            {monitorActive && <section className={'w3dr-fire-panel w3dr-fire-monitors' + (expansion !== null ? ' expanded' : '')} aria-label="周边监控">
                <header><h2>{cameraTitle || '周边监控'}</h2>{expansion !== null
                    ? <button type="button" onClick={() => setExpansion(null)}>返回四宫格</button>
                    : <button type="button" onClick={() => showCamera(views()?.home)}>恢复主视角</button>}</header>
                <div className="w3dr-fire-cameras">{cameras.map((camera, index) => <div key={index} hidden={expansion !== null && expansion !== index}>
                    <button type="button" className="w3dr-fire-camera" aria-label={`切换主视角到 0${index + 1} ${camera.label}`}
                        onClick={() => showCamera(views()?.monitors[index], '周边监控 · ' + camera.label)}>
                        <canvas ref={element => { tiles.current[index] = element; }} /><span>0{index + 1} {camera.label}</span>
                    </button>
                    {expansion === null && <button type="button" className="w3dr-fire-expand" aria-label={`放大监控 ${index + 1}`} onClick={() => setExpansion(index)}>放大</button>}
                </div>)}</div>
            </section>}
        </>}
    </>;
}
