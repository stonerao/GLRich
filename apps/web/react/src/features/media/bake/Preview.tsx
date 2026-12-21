import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { BakeLight, BakeView, DynamicSky } from './model';
import { PreviewManager } from './PreviewManager';

export interface BakePreviewHandle { view(): BakeView | null; screenshot(): string }
interface PreviewStats { meshCount: number; totalVertices: number; totalFaces: number }
export function BakePreview({ file, lights, ambient, ao, sky, hdr, meshes, onStats, onError, ref }: {
    file: File | null; lights: BakeLight[]; ambient: number; ao: number; sky: DynamicSky; hdr: File | null; meshes: string[];
    onStats(value: PreviewStats | null): void; onError(value: string): void; ref?: Ref<BakePreviewHandle>;
}) {
    const container = useRef<HTMLDivElement>(null), callbacks = useRef({ onStats, onError }); callbacks.current = { onStats, onError };
    const [manager, setManager] = useState<PreviewManager | null>(null), [loading, setLoading] = useState(false), [ready, setReady] = useState(false), [info, setInfo] = useState('');
    const lightKey = JSON.stringify(lights), skyKey = JSON.stringify(sky), meshKey = JSON.stringify(meshes);
    useImperativeHandle(ref, () => ({ view: () => manager && ready ? manager.getViewState() : null, screenshot: () => manager && ready ? manager.captureScreenshot() : '' }), [manager, ready]);
    useEffect(() => {
        if (!container.current) return;
        let current: PreviewManager;
        try { current = new PreviewManager(container.current); setManager(current); }
        catch (reason) { callbacks.current.onError(reason instanceof Error ? reason.message : '无法启动本地预览'); return; }
        return () => { current.dispose(); };
    }, []);
    useEffect(() => {
        if (!manager) return;
        let active = true; setReady(false); setInfo(''); callbacks.current.onStats(null);
        if (!file) { manager.clearModel(); setLoading(false); return () => { active = false; }; }
        if (/\.blend$/i.test(file.name)) { manager.clearModel(); setLoading(false); callbacks.current.onError('BLEND 文件不支持浏览器本地预览，仍可由服务端分析'); return () => { active = false; }; }
        setLoading(true);
        void manager.loadModel(file).then(value => {
            if (!active) return;
            setReady(true); setInfo(`Mesh ${value.meshCount} · 顶点 ${value.totalVertices.toLocaleString()} · 面数 ${value.totalFaces.toLocaleString()}`);
            callbacks.current.onStats(value); callbacks.current.onError('');
        }).catch(reason => { if (active) callbacks.current.onError(reason instanceof Error ? reason.message : '本地预览失败'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [manager, file]);
    useEffect(() => { manager?.updateLights(lights); }, [manager, lightKey]);
    useEffect(() => { manager?.setAmbientIntensity(ambient); }, [manager, ambient]);
    useEffect(() => { manager?.setAOStrength(ao); }, [manager, ao]);
    useEffect(() => { manager?.setSelectedMeshes(meshes); }, [manager, meshKey]);
    useEffect(() => {
        if (!manager) return;
        let active = true;
        if (sky.enabled) manager.updateDynamicSky(sky);
        else {
            manager.clearDynamicSky();
            if (hdr) void manager.loadHDR(hdr).catch(reason => { if (active) callbacks.current.onError('HDR 预览加载失败：' + (reason instanceof Error ? reason.message : String(reason))); });
            else manager.clearHDR();
        }
        return () => { active = false; };
    }, [manager, skyKey, hdr]);
    return <div className="bake-preview" ref={container} aria-label="本地模型预览" aria-busy={loading || undefined}>
        {!file && <p className="bake-preview__overlay">选择模型后显示预览</p>}{loading && <p className="bake-preview__overlay">正在加载模型…</p>}{info && <p className="bake-preview__info">{info}</p>}
    </div>;
}
