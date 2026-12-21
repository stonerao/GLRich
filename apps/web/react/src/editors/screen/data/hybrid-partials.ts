import { isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import type { DataResponse } from './runtime';

const fields: Record<string, string[]> = {
    Graph: ['nodes', 'links', 'categories'],
    Sankey: ['label', 'links', 'levels'],
    Heatmap: ['seriesData', 'xAxis', 'yAxis']
};

interface Candidate {
    revision: number;
    dataset: unknown;
    native: boolean;
    failed: boolean;
    error?: unknown;
}

export function createHybridPartialProjection(kind: string) {
    const sections = fields[kind], candidates = new WeakMap<DataResponse, Candidate>();
    let previous: DataRecord | undefined, lastResult: DataResponse | undefined, lastCandidate: Candidate | undefined, revision = 0;
    const candidate = (result: DataResponse, load: () => unknown): Candidate => {
        if (result === lastResult && lastCandidate) return lastCandidate;
        const cached = candidates.get(result);
        if (cached?.revision === revision) return cached;
        let next: Candidate;
        try {
            const dataset = load(), input = record(dataset);
            const native = Boolean(sections && dataset && typeof dataset === 'object' && !Array.isArray(dataset) &&
                (Array.isArray(input[sections[0]]) || !Array.isArray(input.source) && sections.some(name => Array.isArray(input[name]))));
            if (native) {
                const merged = { ...input };
                for (const name of sections) if (!Array.isArray(merged[name]) && Array.isArray(previous?.[name])) merged[name] = previous![name];
                next = { revision, dataset: isCanonicalModelDataset(dataset) ? markCanonicalModelDataset(merged) : merged, native, failed: false };
            } else next = { revision, dataset, native, failed: false };
        } catch (error) { next = { revision, dataset: null, native: false, failed: true, error }; }
        candidates.set(result, next);
        return next;
    };
    return {
        observe(result: DataResponse, load: () => unknown) {
            if (result === lastResult) return;
            const next = candidate(result, load);
            lastResult = result; lastCandidate = next; previous = next.native ? record(next.dataset) : undefined; revision++;
        },
        read(result: DataResponse, load: () => unknown) {
            const next = candidate(result, load);
            if (next.failed) throw next.error;
            return next.dataset;
        }
    };
}
