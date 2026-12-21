import type { W3DSession } from '../core/index.js';
import type { W3DRuntime } from '../runtime/scene.js';
export interface ComponentReadyRequest { componentId: string; state?: string; timeoutMs?: number; intervalMs?: number }
export async function waitComponentReady(session: W3DSession, runtime: () => W3DRuntime | null, request: ComponentReadyRequest, signal: AbortSignal) {
    const component = session.getSnapshot().document.components.find(item => item.id === request.componentId);
    if (!component) throw new Error('目标组件已不存在');
    if (request.state && !['ready', 'modelLoaded'].includes(request.state)) throw new Error('无效的组件就绪状态');
    if (request.state === 'modelLoaded' && component.type !== 'ModelLoader') throw new Error('目标不是模型加载器');
    const timeout = Math.min(180000, Math.max(1000, request.timeoutMs && request.timeoutMs > 0 ? request.timeoutMs : 60000));
    const interval = Math.min(5000, Math.max(100, request.intervalMs && request.intervalMs > 0 ? request.intervalMs : 300));
    const started = Date.now(); let owner = runtime();
    for (;;) {
        signal.throwIfAborted();
        if (session.getSnapshot().document.components.find(item => item.id === component.id) !== component) throw new Error('等待目标已变化');
        const current = runtime(); if (owner && current !== owner) throw new Error('三维运行实例已变化'); owner ||= current;
        const instance = current?.getScene()?.componentManager.getAll().find(item => item.config.id === component.id) as { isMounted?: boolean; isLoading?: boolean; model?: unknown; gltf?: { scene?: unknown }; loadError?: unknown; config: Record<string, unknown> } | undefined;
        if (instance) {
            if (instance.loadError) throw new Error('组件加载失败：' + (instance.loadError instanceof Error ? instance.loadError.message : String(instance.loadError)));
            if (component.type === 'ModelLoader') {
                const url = String(instance.config.url || component.config.url || '');
                if (!url) throw new Error('模型加载器没有模型资源 URL');
                if ((instance.model || instance.gltf?.scene) && !instance.isLoading) return { componentId: component.id, name: component.name, type: component.type, url, progress: 1, ready: true };
            } else if (instance.isMounted !== false && !instance.isLoading) return { componentId: component.id, name: component.name, type: component.type, ready: true };
        }
        const remaining = timeout - (Date.now() - started); if (remaining <= 0) throw new Error('等待组件就绪超时');
        await new Promise<void>((resolve, reject) => {
            signal.throwIfAborted();
            const abort = () => { clearTimeout(timer); reject(signal.reason); };
            const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, Math.min(interval, remaining));
            signal.addEventListener('abort', abort, { once: true });
        });
    }
}
