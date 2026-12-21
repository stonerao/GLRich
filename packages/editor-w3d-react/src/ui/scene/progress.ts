import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { W3DRuntime } from '../../runtime/scene.js';

type ModelTransfer = NonNullable<ModelLoader['loadTransfer']>;
export interface ModelLoad {
    ref: string; name: string; phase: ModelTransfer['phase'] | 'prepare' | 'material';
    loaded?: number; total?: number; bytesPerSecond?: number; progress: number;
}
export interface ModelLoadingSummary { count: number; name: string; progress: number; items?: ModelLoad[] }
export const normalizeLoadProgress = (value: unknown) => { const progress = Number(value); return Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0; };
const phases = { download: '正在下载', parse: '正在解析', cache: '正在读取缓存', prepare: '正在加载', material: '正在处理材质' };
export const modelPhase = (item: ModelLoad) => phases[item.phase] + ' · ' + item.name;
export function modelLoadingTitle(state: ModelLoadingSummary) {
    if (state.count > 1) return `正在加载 ${state.count} 个模型`;
    return state.items?.[0] ? modelPhase(state.items[0]) : '正在加载' + (state.name || '模型');
}
export function formatTransferBytes(bytes: number) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) { bytes /= 1024; unit++; }
    return bytes.toFixed(unit ? 1 : 0) + ' ' + units[unit];
}
export function observeModelLoading(runtime: W3DRuntime, report: (state: ModelLoadingSummary) => void) {
    const bindings = new Map<string, { instance: ModelLoader; material: boolean; off(): void }>();
    let active = true, signature = '';
    const publish = () => {
        if (!active) return;
        const items: ModelLoad[] = [];
        for (const [ref, { instance, material }] of bindings) {
            if (instance.isDisposed || instance.loadError || (!instance.isLoading && !material)) continue;
            const transfer = instance.isLoading ? instance.loadTransfer : null;
            const total = transfer?.total;
            items.push({
                ref, name: instance.name || ref, phase: transfer?.phase ?? (instance.isLoading ? 'prepare' : 'material'),
                loaded: transfer?.phase === 'cache' && !transfer.loaded ? undefined : transfer?.loaded, total, bytesPerSecond: transfer?.bytesPerSecond,
                progress: normalizeLoadProgress(total && transfer ? transfer.loaded / total : instance.loadProgress),
            });
        }
        const state = { count: items.length, name: items[0]?.name || '', progress: items[0]?.progress ?? 0, items }, key = JSON.stringify(state);
        if (key !== signature) { signature = key; report(state); }
    };
    const reconcile = () => {
        if (!active) return;
        const scene = runtime.getScene(), records = (scene?.getRuntimeService('readiness').getSnapshot().components || []) as { ref: string; type: string; resources: boolean; bindings: boolean }[], current = new Set<string>();
        for (const record of records) {
            if (record.type !== 'ModelLoader') continue;
            const instance = (scene?.componentManager.get(record.ref) || scene?.componentManager.pendingComponents.get(record.ref)) as ModelLoader | undefined;
            if (!instance || instance.isDisposed) continue;
            current.add(record.ref);
            const binding = bindings.get(record.ref), material = record.resources && !record.bindings;
            if (binding?.instance === instance) { binding.material = material; continue; }
            binding?.off();
            const events = ['loadStart', 'loadProgress', 'loadComplete', 'loadError'];
            for (const event of events) instance.on(event, publish);
            bindings.set(record.ref, { instance, material, off: () => { for (const event of events) instance.off(event, publish); } });
        }
        for (const [key, binding] of bindings) if (!current.has(key)) { binding.off(); bindings.delete(key); }
        publish();
    };
    const offReadiness = runtime.getScene()?.getRuntimeService('readiness').subscribe(reconcile);
    reconcile(); void runtime.ready.then(reconcile, reconcile);
    return () => { active = false; offReadiness?.(); for (const binding of bindings.values()) binding.off(); bindings.clear(); };
}
