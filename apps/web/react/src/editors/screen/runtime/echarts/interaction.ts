import { record, type DataRecord } from '@w3d/screen-core';
import type { ChartInstance } from '../EChartsView';
import { sameRuntime } from '../scripts/clone';

const items = (value: unknown) => Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];

export interface ChartInteractionSnapshot {
    legend: DataRecord[];
    dataZoom: DataRecord[];
    zoomModes: string[][];
    grid3D?: DataRecord[];
    relations?: DataRecord[];
}

const graphLayoutKeys = ['coordinateSystem', 'layout', 'roam', 'scaleLimit', 'left', 'right', 'top', 'bottom', 'width', 'height'];
const sankeyLayoutKeys = ['orient', 'nodeAlign', 'nodeWidth', 'nodeGap', 'layoutIterations', 'left', 'right', 'top', 'bottom', 'width', 'height'];
const relationNodes = (series: DataRecord) => Array.isArray(series.data) ? series.data : Array.isArray(series.nodes) ? series.nodes : [];

function relationSeries(value: unknown): DataRecord[] {
    return items(value).map(value => {
        const series = record(value), type = series.type;
        if (type === 'graph') return Object.fromEntries(['id', 'name', 'type', 'center', 'zoom', ...graphLayoutKeys].map(key => [key, series[key]]));
        if (type === 'sankey') return { ...Object.fromEntries(['id', 'name', 'type', ...sankeyLayoutKeys].map(key => [key, series[key]])), data: relationNodes(series).map(value => {
            const node = record(value);
            return { id: node.id, name: node.name, depth: node.depth, localX: node.localX, localY: node.localY };
        }) };
        return { id: series.id, name: series.name, type };
    });
}

export function captureChartInteraction(chart: ChartInstance, retain3DCamera = false): ChartInteractionSnapshot {
    const live = chart.getOption() as DataRecord;
    const model = (chart as unknown as { getModel(): { getComponent(type: string, index: number): { getRangePropMode?: () => string[] } | undefined } }).getModel();
    const zoom = items(live.dataZoom);
    return {
        legend: items(live.legend).map(value => { const item = record(value); return { id: item.id, selected: { ...record(item.selected) } }; }),
        dataZoom: zoom.map(value => { const item = record(value); return { id: item.id, start: item.start, end: item.end, startValue: item.startValue, endValue: item.endValue }; }),
        zoomModes: zoom.map((_, index) => model?.getComponent('dataZoom', index)?.getRangePropMode?.() || ['percent', 'percent']),
        relations: relationSeries(live.series),
        ...(retain3DCamera ? { grid3D: items(live.grid3D).map(value => { const item = record(value); return { id: item.id, viewControl: { ...record(item.viewControl) } }; }) } : {})
    };
}

function matchingIndex(previous: unknown[], next: unknown[], index: number) {
    const id = record(next[index]).id;
    if (id !== undefined && id !== null) {
        const matches = previous.flatMap((item, position) => record(item).id === id ? [position] : []);
        return matches.length === 1 ? matches[0] : -1;
    }
    return previous.length === next.length && record(previous[index]).id == null ? index : -1;
}

function retainLegends(before: DataRecord, after: DataRecord, live: ChartInteractionSnapshot) {
    const previous = items(before.legend), next = items(after.legend), current = items(live.legend);
    next.forEach((value, index) => {
        const position = matchingIndex(previous, next, index);
        if (position < 0 || !current[position]) return;
        const old = record(previous[position]), target = record(value), actual = record(current[position]);
        if (!sameRuntime(old.selectedMode, target.selectedMode)) return;
        const prior = record(old.selected), authored = record(target.selected), selected = { ...record(actual.selected) };
        for (const key of new Set([...Object.keys(prior), ...Object.keys(authored)])) {
            if (Object.hasOwn(prior, key) === Object.hasOwn(authored, key) && Object.is(prior[key], authored[key])) continue;
            if (Object.hasOwn(authored, key)) Object.defineProperty(selected, key, { value: authored[key], writable: true, enumerable: true, configurable: true }); else delete selected[key];
        }
        target.selected = selected;
    });
}

const zoomIdentity = ['id', 'type', 'xAxisIndex', 'xAxisId', 'yAxisIndex', 'yAxisId', 'radiusAxisIndex', 'radiusAxisId', 'angleAxisIndex', 'angleAxisId', 'singleAxisIndex', 'singleAxisId', 'rangeMode', 'start', 'end', 'startValue', 'endValue'];
export function chartInteractionConfig(option: DataRecord, retain3DCamera = false): DataRecord {
    return {
        legend: items(option.legend).map(value => {
            const legend = record(value);
            return { id: legend.id, selectedMode: legend.selectedMode, selected: legend.selected };
        }),
        dataZoom: items(option.dataZoom).map(value => {
            const zoom = record(value);
            return Object.fromEntries(zoomIdentity.map(key => [key, zoom[key]]));
        }),
        relations: relationSeries(option.series),
        ...(retain3DCamera ? { grid3D: items(option.grid3D).map(value => { const grid = record(value); return { id: grid.id, viewControl: { ...record(grid.viewControl) } }; }) } : {})
    };
}

function retainZoom(before: DataRecord, after: DataRecord, live: ChartInteractionSnapshot) {
    const previous = items(before.dataZoom), next = items(after.dataZoom), current = items(live.dataZoom);
    next.forEach((value, index) => {
        const position = matchingIndex(previous, next, index);
        if (position < 0 || !current[position]) return;
        const old = record(previous[position]), target = record(value), actual = record(current[position]);
        if (zoomIdentity.some(key => !sameRuntime(old[key], target[key]))) return;
        const modes = live.zoomModes[position] || ['percent', 'percent'];
        for (const [at, percent, absolute] of [[0, 'start', 'startValue'], [1, 'end', 'endValue']] as const) {
            const key = modes[at] === 'value' ? absolute : percent, other = key === percent ? absolute : percent;
            if (actual[key] !== undefined && actual[key] !== null) { target[key] = actual[key]; delete target[other]; }
        }
    });
}

function retainCamera(before: DataRecord, after: DataRecord, live: ChartInteractionSnapshot) {
    const previous = items(before.grid3D), next = items(after.grid3D), current = live.grid3D || [];
    const dependencies: Record<string, string[]> = { alpha: ['projection', 'minAlpha', 'maxAlpha'], beta: ['projection', 'minBeta', 'maxBeta'], distance: ['projection', 'minDistance', 'maxDistance'], center: ['projection'] };
    next.forEach((value, index) => {
        const position = matchingIndex(previous, next, index);
        if (position < 0 || !current[position]) return;
        const old = record(record(previous[position]).viewControl), target = record(value), authored = { ...record(target.viewControl) }, actual = record(current[position].viewControl);
        for (const [field, related] of Object.entries(dependencies)) {
            if ([field, ...related].some(key => !sameRuntime(old[key], authored[key])) || actual[field] === undefined || actual[field] === null) continue;
            authored[field] = Array.isArray(actual[field]) ? [...actual[field] as unknown[]] : actual[field];
        }
        target.viewControl = authored;
    });
}

function uniqueRelationNodes(nodes: unknown[]) {
    const result = new Map<string, DataRecord | null>();
    for (const value of nodes) {
        const node = record(value), identity = node.id ?? node.name;
        if (identity === undefined || identity === null) continue;
        const key = String(identity);
        result.set(key, result.has(key) ? null : node);
    }
    return result;
}

function retainRelations(before: DataRecord, after: DataRecord, live: ChartInteractionSnapshot) {
    const previous = items(before.relations), next = items(after.series), current = live.relations || [];
    next.forEach((value, index) => {
        const target = record(value), position = matchingIndex(previous, next, index);
        if (position < 0 || !current[position]) return;
        const old = record(previous[position]), actual = current[position];
        if (old.type !== target.type || old.type !== actual.type || !['graph', 'sankey'].includes(String(old.type))) return;
        if (target.id == null) {
            if (!sameRuntime(old.name, target.name)) return;
            const sameIdentity = (item: unknown) => { const series = record(item); return series.id == null && series.type === target.type && sameRuntime(series.name, target.name); };
            if (previous.filter(sameIdentity).length !== 1 || next.filter(sameIdentity).length !== 1) return;
        }
        const dependencies = old.type === 'graph' ? graphLayoutKeys : sankeyLayoutKeys;
        if (dependencies.some(key => !sameRuntime(old[key], target[key]))) return;
        if (old.type === 'graph') {
            if (target.coordinateSystem && target.coordinateSystem !== 'view') return;
            for (const field of ['center', 'zoom']) {
                if (!sameRuntime(old[field], target[field]) || actual[field] === undefined || actual[field] === null) continue;
                target[field] = Array.isArray(actual[field]) ? [...actual[field] as unknown[]] : actual[field];
            }
            return;
        }
        const prior = uniqueRelationNodes(relationNodes(old)), rendered = uniqueRelationNodes(relationNodes(actual)), desired = uniqueRelationNodes(relationNodes(target));
        for (const [identity, node] of desired) {
            const previousNode = prior.get(identity), actualNode = rendered.get(identity);
            if (!node || !previousNode || !actualNode || !sameRuntime(previousNode.depth, node.depth)) continue;
            for (const field of ['localX', 'localY']) {
                if (sameRuntime(previousNode[field], node[field]) && typeof actualNode[field] === 'number' && Number.isFinite(actualNode[field])) node[field] = actualNode[field];
            }
        }
    });
}

export function retainChartInteraction(before: DataRecord, after: DataRecord, live: ChartInteractionSnapshot, retainDataZoom = true, retain3DCamera = false) {
    retainLegends(before, after, live);
    if (retainDataZoom) retainZoom(before, after, live);
    if (retain3DCamera) retainCamera(before, after, live);
    retainRelations(before, after, live);
}
