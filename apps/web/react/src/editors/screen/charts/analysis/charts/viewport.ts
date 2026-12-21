import { record } from '@w3d/screen-core';
import type { AnalysisKind } from '../types';

function treeExtent(nodes: unknown[]): { leaves: number; levels: number } {
    const branches = nodes.map(value => {
        const children = record(value).children;
        return Array.isArray(children) && children.length ? treeExtent(children) : { leaves: 1, levels: 0 };
    });
    return {
        leaves: branches.reduce((sum, branch) => sum + branch.leaves, 0),
        levels: 1 + Math.max(0, ...branches.map(branch => branch.levels))
    };
}

export function analysisChartViewport(kind: AnalysisKind, chart: { xAxis?: unknown; yAxis?: unknown; series?: unknown }) {
    if (kind === 'CohortMatrix') {
        const columns = record(chart.xAxis).data, rows = record(chart.yAxis).data;
        return {
            minimumBodyWidth: Math.min(8192, 128 + (Array.isArray(columns) ? columns.length : 0) * 64),
            minimumBodyHeight: Math.min(8192, 120 + (Array.isArray(rows) ? rows.length : 0) * 28)
        };
    }
    if (kind === 'ContributionTree') {
        const series = Array.isArray(chart.series) ? chart.series[0] : chart.series;
        const data = record(series).data;
        const extent = treeExtent(Array.isArray(data) ? data : []);
        // 相邻分支的叶节点间距最多按两份分摊，保留双行标签和展开后的空间。
        const minimumBodyHeight = Math.min(8192, Math.max(240, extent.leaves * 72 + 48));
        return { minimumBodyWidth: Math.min(8192, (extent.levels + 1) * 184), minimumBodyHeight, initialBodyCenterY: minimumBodyHeight / 2 };
    }
    return {};
}
