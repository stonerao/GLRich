import type { W3DProject } from '../../core/index.js';
import type { SceneLoadStatus } from './status.js';

export function createDocumentReadiness(current: () => W3DProject) {
    type Waiter = { document: W3DProject; finish: (error?: Error) => void };
    const waiters = new Set<Waiter>();
    let observed: { document: W3DProject; status: SceneLoadStatus } | null = null;
    const changed = () => new Error('当前场景已变化，原加载请求已停止');
    return {
        report(document: W3DProject, status: SceneLoadStatus) {
            observed = { document, status };
            for (const waiter of waiters) {
                if (current() !== waiter.document) waiter.finish(changed());
                else if (waiter.document === document && !status.loading) waiter.finish(status.error ? new Error(status.error) : undefined);
            }
        },
        wait(document: W3DProject, signal: AbortSignal): Promise<void> {
            signal.throwIfAborted();
            if (current() !== document) return Promise.reject(changed());
            if (observed?.document === document && !observed.status.loading) return observed.status.error ? Promise.reject(new Error(observed.status.error)) : Promise.resolve();
            return new Promise((resolve, reject) => {
                const abort = () => waiter.finish(signal.reason), waiter: Waiter = { document, finish: error => { waiters.delete(waiter); signal.removeEventListener('abort', abort); if (error) reject(error); else resolve(); } };
                waiters.add(waiter); signal.addEventListener('abort', abort, { once: true });
            });
        },
        clear(message: string) { observed = null; for (const waiter of waiters) waiter.finish(new Error(message)); }
    };
}
