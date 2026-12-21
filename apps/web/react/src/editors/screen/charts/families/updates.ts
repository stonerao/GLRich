import { record, type DataRecord } from '@w3d/screen-core';
import { applyComparativeDirection } from '../settings/series';

export function applySeriesConfigUpdates(next: DataRecord, before: DataRecord, key: string) {
    const series = (Array.isArray(next.series) ? next.series : next.series ? [next.series] : []).map(record);
    const previous = (Array.isArray(before.series) ? before.series : before.series ? [before.series] : []).map(record);
    const first = series[0];
    if (key === 'BarComparative' && next.direction !== before.direction) applyComparativeDirection(next);
    if (key === 'PieCommon' && first && next.type !== before.type) {
        first.radius = next.type === 'ring' ? ['40%', '65%'] : '70%';
        first.roseType = next.type === 'rose' ? 'radius' : false;
    }
    if (key === 'PieCommon' && next.isCarousel !== before.isCarousel) {
        const legends = Array.isArray(next.legend) ? next.legend : [next.legend ||= {}];
        for (const legend of legends) record(legend).show = !next.isCarousel;
    }
    if (key === 'Dial' && first && next.dialShape !== before.dialShape) {
        first.startAngle = next.dialShape === 'half' ? 180 : 225;
        first.endAngle = next.dialShape === 'half' ? 0 : -45;
        first.center = next.dialShape === 'half' ? ['50%', '70%'] : ['50%', '55%'];
    }
    series.forEach((item, index) => {
        const old = previous[index] || {};
        if (key === 'Dial' && record(item.progress).width !== record(old.progress).width) {
            item.axisLine = { ...record(item.axisLine), lineStyle: { ...record(record(item.axisLine).lineStyle), width: record(item.progress).width } };
        }
        if ((key === 'BubbleCommon' || key === 'ScatterCommon') && !old.markArea && item.markArea) {
            const area = record(item.markArea);
            item.markArea = { silent: true, data: [[{ xAxis: 'min', yAxis: 'min' }, { xAxis: 'max', yAxis: 'max' }]], ...area, itemStyle: { color: 'transparent', borderWidth: 1, borderType: 'dashed', ...record(area.itemStyle) } };
        }
        if ((key === 'BubbleCommon' || key === 'ScatterCommon') && !old.markPoint && item.markPoint) {
            item.markPoint = { symbol: 'pin', symbolSize: 50, data: [{ type: 'max', name: 'Max' }, { type: 'min', name: 'Min' }], ...record(item.markPoint) };
        }
    });
}
