import type { AnalysisSelection, InsightTimeMessage } from './types.js';
import type { InsightFilter, InsightFilterSource } from './filters/model.js';

export interface InsightMessage { sourceId: string; ownerId?: string; selection: AnalysisSelection | null; sample?: boolean }
export function createValueSignal<T>(initial: T) {
    let value = initial;
    const listeners = new Set<() => void>();
    return {
        getSnapshot: () => value,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        get value() { return value; },
        set value(next: T) { if (Object.is(value, next)) return; value = next; for (const listener of [...listeners]) listener(); },
        clearListeners: () => listeners.clear()
    };
}
export type ValueSignal<T> = ReturnType<typeof createValueSignal<T>>;

export function createInsightScope<QuerySelection = unknown, QuerySource = unknown>() {
    const messages = new Map<string, ValueSignal<InsightMessage | null>>();
    const times = new Map<string, ValueSignal<InsightTimeMessage | null>>();
    const filters = new Map<string, ValueSignal<Record<string, InsightFilter>>>();
    const resets = new Map<string, ValueSignal<number>>();
    const sources = new Map<string, ValueSignal<Record<string, InsightFilterSource>>>();
    const querySelections = new Map<string, ValueSignal<Record<string, QuerySelection>>>();
    const querySources = new Map<string, ValueSignal<Record<string, QuerySource>>>();
    const key = (name: string, sample: boolean) => JSON.stringify([name, sample]);
    function signal<T>(map: Map<string, ValueSignal<T>>, name: string, initial: T): ValueSignal<T> {
        let value = map.get(name);
        if (!value) { value = createValueSignal(initial); map.set(name, value); }
        return value;
    }
    return {
        channel: (name: string, sample = false) => signal(messages, key(name, sample), null),
        timeChannel: (name: string) => signal(times, name, null),
        filters: (name: string, sample = false) => signal(filters, key(name, sample), {}),
        filterReset: (name: string, sample = false) => signal(resets, key(name, sample), 0),
        filterSources: (name: string, sample = false) => signal(sources, key(name, sample), {}),
        querySelections: (name: string) => signal(querySelections, name, {}),
        querySources: (name: string) => signal(querySources, name, {}),
        setQuerySelection(name: string, sourceId: string, value: QuerySelection | null) {
            if (!name) return;
            const target = signal(querySelections, name, {}), next = { ...target.value };
            if (value) next[sourceId] = value; else delete next[sourceId];
            target.value = next;
        },
        setQuerySource(name: string, sourceId: string, value: QuerySource | null) {
            if (!name) return;
            const target = signal(querySources, name, {}), next = { ...target.value };
            if (value) next[sourceId] = value; else delete next[sourceId];
            target.value = next;
        },
        publish(name: string, value: InsightMessage) { if (name) signal(messages, key(name, Boolean(value.sample)), null).value = value; },
        setFilter(name: string, sourceId: string, value: InsightFilter | null, sample = false) {
            if (!name) return;
            const target = signal(filters, key(name, sample), {}), next = { ...target.value };
            if (value) next[sourceId] = value; else delete next[sourceId];
            target.value = next;
        },
        setFilterSource(name: string, sourceId: string, value: InsightFilterSource | null, sample = false) {
            if (!name) return;
            const target = signal(sources, key(name, sample), {}), next = { ...target.value };
            if (value) next[sourceId] = value; else delete next[sourceId];
            target.value = next;
        },
        resetFilters(name: string, sample = false) {
            const id = key(name, sample); signal(filters, id, {}).value = {}; signal(resets, id, 0).value++;
            signal(messages, id, null).value = null;
            if (!sample) signal(querySelections, name, {}).value = {};
        },
        publishTime(name: string, message: InsightTimeMessage) { if (name) signal(times, name, null).value = message; },
        reset() {
            for (const value of messages.values()) value.value = null;
            for (const value of times.values()) value.value = null;
            for (const value of filters.values()) value.value = {};
            for (const value of sources.values()) value.value = {};
            for (const value of resets.values()) value.value++;
            for (const value of querySelections.values()) value.value = {};
            for (const value of querySources.values()) value.value = {};
        }
    };
}
export type InsightScope<QuerySelection = unknown, QuerySource = unknown> = ReturnType<typeof createInsightScope<QuerySelection, QuerySource>>;
