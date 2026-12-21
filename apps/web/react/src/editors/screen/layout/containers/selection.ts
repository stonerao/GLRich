import type { ScreenComponent } from '@w3d/screen-core';
import type { PageInsightScope } from '../../charts/analysis/scope';

export function createContainerSelection(ownerId: string, scope: PageInsightScope) {
    const channels = new Map<string, { name: string; sample: boolean }>(), queries = new Set<string>();
    const subscriptions = new Map<string, () => void>(), listeners = new Set<() => void>();
    const notify = () => listeners.forEach(listener => listener());
    const ownsSelection = () => [...channels.values()].some(({ name, sample }) => {
        const value = scope.channel(name, sample).value;
        return value?.ownerId === ownerId && Boolean(value.selection);
    }) || [...queries].some(name => Object.values(scope.querySelections(name).value).some(query => query.ownerId === ownerId && query.filters.length));
    function clear() {
        for (const { name, sample } of channels.values()) {
            const channel = scope.channel(name, sample);
            if (channel.value?.ownerId === ownerId) channel.value = null;
        }
        for (const name of queries) {
            const channel = scope.querySelections(name), next = { ...channel.value };
            for (const [id, query] of Object.entries(next)) if (query.ownerId === ownerId) delete next[id];
            channel.value = next;
        }
    }
    return {
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        getSnapshot: ownsSelection,
        retain(items: ScreenComponent[]) {
            const nodes: ScreenComponent[] = [];
            const walk = (items: ScreenComponent[]) => items.forEach(item => { nodes.push(item); walk(item.groupList || []); walk(item.childrenList || []); });
            walk(items);
            const ids = new Set(nodes.map(item => item.id));
            for (const item of nodes) {
                const option = item.option;
                const name = String(option.interactionScope || ''), sample = option.dataMode === 'sample', channel = scope.channel(name, sample), message = channel.value;
                if (message?.selection && ids.has(message.ownerId || message.sourceId)) {
                    const key = JSON.stringify([name, sample]);
                    channels.set(key, { name, sample });
                    if (!subscriptions.has(key)) subscriptions.set(key, channel.subscribe(notify));
                    channel.value = { ...message, ownerId };
                }
                if (sample) continue;
                const group = String(option.filterScope || ''), queryChannel = scope.querySelections(group), next = { ...queryChannel.value };
                let changed = false;
                for (const [id, query] of Object.entries(next)) if (query.filters.length && ids.has(query.ownerId || id)) { next[id] = { ...query, ownerId }; changed = true; }
                if (changed) {
                    queries.add(group);
                    const key = 'query:' + group;
                    if (!subscriptions.has(key)) subscriptions.set(key, queryChannel.subscribe(notify));
                    queryChannel.value = next;
                }
            }
            notify();
        },
        clear,
        dispose() { clear(); subscriptions.forEach(unsubscribe => unsubscribe()); subscriptions.clear(); listeners.clear(); }
    };
}
