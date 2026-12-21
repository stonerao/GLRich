export interface IndustrialEntry {
    sceneId: string;
    interactionScope: string;
    actionRef: 'task.create' | 'observation.create';
    origin: 'operations' | 'business';
    entityRef: string;
    cameraRef?: string;
    inspectorRef?: string;
    inspectionRecordRef?: string;
}
export function createIndustrialEntryRegistry() {
    const entries = new Map<string, { sceneId: string; group: string; accept: (entry: IndustrialEntry) => boolean; available: (entry: IndustrialEntry) => boolean }>();
    const routes = new Map<string, { sceneId: string; group: string; open: (entry: IndustrialEntry, signal: AbortSignal) => Promise<boolean>; pending: Set<AbortController> }>();
    const matches = (input: IndustrialEntry, ids?: ReadonlySet<string>) => [...entries].filter(([id, item]) =>
        (!ids || ids.has(id)) && item.sceneId === input.sceneId && item.group === input.interactionScope && item.available(input)
    );
    return {
        register(id: string, sceneId: string, group: string, accept: (entry: IndustrialEntry) => boolean, available: (entry: IndustrialEntry) => boolean = () => true) {
            const entry = { sceneId, group, accept, available }; entries.set(id, entry);
            return () => { if (entries.get(id) === entry) entries.delete(id); };
        },
        request(input: IndustrialEntry, ids?: ReadonlySet<string>) {
            const candidates = matches(input, ids);
            return candidates.length === 1 && candidates[0][1].accept(input);
        },
        registerRoute(id: string, sceneId: string, group: string, open: (entry: IndustrialEntry, signal: AbortSignal) => Promise<boolean>) {
            if (routes.has(id)) throw Error('工业工作台入口登记重复');
            const route = { sceneId, group, open, pending: new Set<AbortController>() }; routes.set(id, route);
            return () => {
                if (routes.get(id) !== route) return;
                routes.delete(id);
                for (const abort of route.pending) abort.abort();
            };
        },
        async requestAsync(input: IndustrialEntry) {
            const direct = matches(input);
            if (direct.length) return direct.length === 1 && direct[0][1].accept(input);
            const candidates = [...routes.values()].filter(route => route.sceneId === input.sceneId && route.group === input.interactionScope);
            if (candidates.length !== 1) return false;
            const route = candidates[0], abort = new AbortController(); route.pending.add(abort);
            try { return await route.open({ ...input }, abort.signal); }
            finally { route.pending.delete(abort); }
        },
        dispose() { for (const route of routes.values()) for (const abort of route.pending) abort.abort(); routes.clear(); entries.clear(); }
    };
}
