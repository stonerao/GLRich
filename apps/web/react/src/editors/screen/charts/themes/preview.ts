import type { DataRecord } from '@w3d/screen-core';
import globalTheme from '../../runtime/echarts/global-theme.json';

export function palettePreview(theme: DataRecord, kind: 'bar' | 'line'): DataRecord {
    const colors = (Array.isArray(theme.color) ? theme.color : []).slice(0, 7);
    const samples = kind === 'bar' ? [260, 251, 200, 334, 366, 256, 253] : [223, 456, 366, 334, 200, 251, 130];
    return {
        animation: false, color: colors, legend: { ...globalTheme.legend, data: colors.map((_, index) => 'data' + (index + 1)) },
        tooltip: { trigger: 'axis', showContent: false, axisPointer: { type: 'shadow' } },
        grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
        xAxis: { ...globalTheme.xAxis, type: 'category', boundaryGap: kind === 'bar', data: samples.map((_, index) => 'data' + (index + 1)), axisTick: { alignWithLabel: true } },
        yAxis: { ...globalTheme.yAxis, show: true, type: 'value' },
        series: colors.map((color, index) => ({
            name: 'data' + (index + 1), type: kind, itemStyle: { color },
            data: samples.map(value => Math.round(value * (index + 1) / (colors.length + 1)) * 2),
            ...(kind === 'line' ? { smooth: true, showSymbol: false, lineStyle: { width: 1, type: 'solid', color }, emphasis: { focus: 'series' },
                areaStyle: { opacity: .8, color: typeof color === 'string' ? { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 1, color }, { offset: 0, color }] } : color } } : {})
        }))
    };
}
