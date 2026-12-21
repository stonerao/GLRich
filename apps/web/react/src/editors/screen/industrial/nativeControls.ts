export interface NativeWorkspaceControl {
    componentId: string;
    sceneRef: string;
    getState(): Record<string, any>;
    execute(action: string, params: Record<string, any>, options: {
        owner: string;
        signal: AbortSignal;
    }): unknown | Promise<unknown>;
    releaseOwner?(owner: string): void;
}
export function createNativeWorkspaceRegistry() {
    const controls = new Map<string, NativeWorkspaceControl>();
    const waiting = new Set<() => void>();
    const key = (componentId: string, sceneRef: string) => JSON.stringify([componentId, sceneRef]);
    const requests = new Map<string, Set<() => void>>(), listeners = new Set<() => void>();
    let version = 0;
    const changed = () => { version++; for (const listener of listeners)
        listener(); };
    function request(componentId: string, sceneRef: string, signal: AbortSignal) {
        signal.throwIfAborted();
        const id = key(componentId, sceneRef), entries = requests.get(id) || new Set<() => void>();
        const release = () => {
            if (!entries.delete(release))
                return;
            signal.removeEventListener('abort', release);
            if (!entries.size)
                requests.delete(id);
            changed();
        };
        entries.add(release);
        requests.set(id, entries);
        signal.addEventListener('abort', release, { once: true });
        changed();
        return release;
    }
    function registerNativeWorkspaceControl(control: NativeWorkspaceControl) {
        const id = key(control.componentId, control.sceneRef);
        if (controls.has(id))
            throw new Error('原生组件控制入口重复');
        controls.set(id, control);
        return () => { if (controls.get(id) === control)
            controls.delete(id); };
    }
    function getNativeWorkspaceControl(componentId: string, sceneRef: string) {
        return controls.get(key(componentId, sceneRef)) || null;
    }
    function waitNativeWorkspaceControl(componentId: string, sceneRef: string, signal: AbortSignal, timeoutMs = 10000) {
        signal.throwIfAborted();
        return new Promise<NativeWorkspaceControl>((resolve, reject) => {
            const start = Date.now();
            const finish = (error?: Error, control?: NativeWorkspaceControl) => { clearInterval(timer); waiting.delete(aborted); signal.removeEventListener('abort', aborted); if (error)
                reject(error);
            else
                resolve(control!); };
            const aborted = () => finish(new Error('等待原生组件已取消'));
            const check = () => {
                const control = getNativeWorkspaceControl(componentId, sceneRef);
                if (control?.getState().ready)
                    finish(undefined, control);
                else if (Date.now() - start >= timeoutMs)
                    finish(new Error(control?.getState().error || '等待已绑定原生组件就绪超时'));
            };
            const timer = setInterval(check, 50);
            waiting.add(aborted);
            signal.addEventListener('abort', aborted, { once: true });
            check();
        });
    }
    async function executeNativeWorkspaceControl(componentId: string, sceneRef: string, action: string, params: Record<string, any>, options: {
        owner: string;
        signal: AbortSignal;
    }) {
        options.signal.throwIfAborted();
        const control = getNativeWorkspaceControl(componentId, sceneRef);
        if (!control)
            throw new Error('绑定的原生组件尚未挂载控制入口');
        const value = await control.execute(action, params, options);
        options.signal.throwIfAborted();
        if (getNativeWorkspaceControl(componentId, sceneRef) !== control)
            throw new Error('原生组件已被替换');
        const receipt = value && typeof value === 'object' ? value as {
            success?: boolean;
            message?: string;
        } : null;
        if (value === false || receipt?.success === false)
            throw new Error(receipt?.message || '原生组件没有完成操作');
        return value;
    }
    return { register: registerNativeWorkspaceControl, get: getNativeWorkspaceControl, wait: waitNativeWorkspaceControl, execute: executeNativeWorkspaceControl, request,
        requested: (componentId: string, sceneRef: string) => requests.has(key(componentId, sceneRef)),
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getSnapshot: () => version,
        dispose: () => { for (const cancel of waiting)
            cancel(); for (const entries of [...requests.values()])
            for (const release of [...entries])
                release(); controls.clear(); } };
}
