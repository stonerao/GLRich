import lineData from './data/LineCommon.json';
import areaData from './data/LineGradientSingle.json';
import pieData from './data/PieCommon.json';
import scatterData from './data/ScatterCommon.json';
import bubbleData from './data/BubbleCommon.json';
import radarData from './data/Radar.json';
import funnelData from './data/Funnel.json';
import treeData from './data/TreeMap.json';
import { lineSeries } from './line';
import { bubbleSeries, scatterSeries } from './scatter';

export const defaultGradientPalette = ['rgba(73, 146, 255, 0.5)', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d'];

export const lineCommon = {
    comparisonMode: 'legacy', rowKey: '', selectionMode: 'entities',
    heading: '指标比较', themePreset: 'industrial-dark', density: 'standard', dataMode: 'pending', aggregate: 'sum', unit: '',
    fields: { entity: 'entity', time: 'time', value: 'value', target: 'target', year: 'previousYear', previous: 'previousPeriod' },
    filterScope: '', filterFields: { entity: 'entity', label: 'name', category: 'category', time: 'time' },
    interactionScope: '', timeScope: '', timeFilter: 'none', timeZone: 'Asia/Shanghai', updatedAt: '', staleAfterSeconds: 0,
    showTarget: true, showYear: true, showPrevious: true, showSparkline: true, positiveMeaning: 'neutral', showZoom: true, showBrush: true,
    tooltip: { show: true, trigger: 'axis', axisPointer: { type: 'line' } },
    legend: {}, grid: {}, xAxis: { show: true, type: 'category' }, yAxis: { show: true, type: 'value' },
    dataset: lineData, series: [lineSeries, lineSeries]
};
export const lineGradientSingle = {
    tooltip: { show: true, trigger: 'axis', axisPointer: { type: 'line' } }, legend: {}, grid: {},
    xAxis: { show: true, type: 'category' }, yAxis: { show: true, type: 'value' }, dataset: areaData,
    lineGradientSingle: { colors: { selected: '#1890ff', text: '#bcd3eb', line: '#666666',
        auxiliary: [...defaultGradientPalette] } },
    series: [{ ...lineSeries, lineStyle: { type: 'solid', width: 3, color: defaultGradientPalette[0] },
        areaStyle: { opacity: .8, color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [{ offset: 0, color: defaultGradientPalette[0] }, { offset: 1, color: 'rgba(0,0,0,0)' }] } } }]
};
export const pieCommon = {
    isCarousel: false, type: 'ring', tooltip: { show: true, trigger: 'item', confine: true }, legend: { show: true }, dataset: pieData,
    series: [{ type: 'pie', radius: ['40%', '65%'], center: ['50%', '60%'], roseType: false, avoidLabelOverlap: false,
        itemStyle: { show: true, borderRadius: 10, borderColor: '#fff', borderWidth: 2 },
        label: { show: false, position: 'outside', formatter: '{b}', fontWeight: 'normal', fontSize: 14, color: '#454E54', textBorderColor: '#ffffff', textBorderWidth: 1 },
        emphasis: { label: { show: true, fontSize: 40, fontWeight: 'bold' }, disabled: false }, labelLine: { show: false, length: 20, length2: 40 } }]
};
export const scatterCommon = {
    dataset: scatterData, legend: {}, grid: {}, tooltip: { showDelay: 0, trigger: 'item', axisPointer: { show: true, type: 'cross', lineStyle: { type: 'dashed', width: 1 } } },
    xAxis: { type: 'value', scale: true }, yAxis: { type: 'value', scale: true },
    series: scatterData.map((_, index) => ({ ...scatterSeries, datasetIndex: index }))
};
const bubbleAxis = {
    type: 'value', scale: true, name: '', nameTextStyle: { color: '#bcd3eb', fontSize: 12 },
    axisLabel: { show: true, color: '#bcd3eb', fontSize: 12, fontFamily: 'Arial' },
    axisLine: { show: true, lineStyle: { color: '#5e6975', width: 1 } },
    axisTick: { show: true, length: 0, lineStyle: { color: '#333333', width: 0 } }
};
export const bubbleCommon = {
    dataset: bubbleData, tooltip: scatterCommon.tooltip, xAxis: bubbleAxis,
    yAxis: { ...bubbleAxis, splitLine: { show: true, lineStyle: { color: 'rgba(255,255,255,0.1)', width: 1, type: 'dashed' } } },
    legend: { show: true, left: 'center', top: 20, itemWidth: 12, itemHeight: 12, itemGap: 25, icon: 'circle', textStyle: { color: '#ffffff', fontSize: 12, fontFamily: 'Arial' } },
    grid: { show: false, left: '10%', top: 60, right: '10%', bottom: 60 },
    series: bubbleData.map((_, index) => ({ ...bubbleSeries, name: '气泡-' + (index + 1), datasetIndex: index }))
};
export const radar = {
    tooltip: { show: true, trigger: 'item', confine: true }, legend: { data: radarData.seriesData.map(item => item.name) }, dataset: radarData,
    radar: { shape: 'polygon', radius: ['0%', '60%'], center: ['50%', '55%'], splitArea: { show: true }, splitLine: { show: true },
        axisName: { show: true, color: '#eee', fontSize: 12 }, axisLine: { show: true }, axisTick: { show: true }, indicator: radarData.radarIndicator },
    series: [{ name: 'radar', type: 'radar', areaStyle: { opacity: .1 }, data: radarData.seriesData }]
};
export const funnel = {
    tooltip: { trigger: 'item' }, legend: {}, dataset: funnelData,
    series: [{ name: 'Funnel', type: 'funnel', top: 70, left: '10%', width: '80%', min: 0, minSize: '0%', maxSize: '100%', sort: 'descending', gap: 5,
        label: { show: true, position: 'inside', fontSize: 12 }, itemStyle: { borderColor: '#fff', borderWidth: 0 }, emphasis: { label: { fontSize: 20 } } }]
};
export const dial = {
    backgroundColor: '#0E1327', dataset: 70, dialShape: 'full',
    series: [{ type: 'gauge', data: [{ value: 70, itemStyle: { color: '#2AF4FF' } }], min: 0, max: 100, splitNumber: 10,
        center: ['50%', '55%'], radius: '80%', startAngle: 225, endAngle: -45,
        progress: { show: true, width: 20, itemStyle: { color: { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: '#00D4E6' }, { offset: 1, color: '#1C80F5' }] } } },
        axisLine: { lineStyle: { width: 20, color: [[1, 'rgba(0,212,230,0.2)']] } },
        axisLabel: { show: true, color: '#eee', fontSize: 14, distance: 25 },
        axisTick: { show: true, splitNumber: 5, lineStyle: { color: '#42E5FB', width: 1 }, length: 6 },
        splitLine: { show: true, length: 12, lineStyle: { color: '#42E5FB', width: 2 } },
        detail: { show: true, fontSize: 30, fontWeight: 'bold', color: '#2AF4FF', offsetCenter: [0, '70%'], formatter: '{value}%', valueAnimation: true },
        pointer: { show: true, length: '60%', width: 4, itemStyle: { color: '#2AF4FF' } },
        anchor: { show: true, size: 10, itemStyle: { color: '#2AF4FF' } }, title: { show: false }, animationDuration: 2000 }]
};
export const treeMap = { dataset: treeData, series: [{ name: 'treemap', type: 'treemap', leafDepth: 1, roam: false, data: treeData }] };
