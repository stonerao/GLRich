import type { DataRecord } from '@w3d/screen-core';
import dataJson from './data.json';

export const option: DataRecord = {
    comparisonMode: 'legacy', rowKey: '', selectionMode: 'entities',
    heading: '指标比较', themePreset: 'industrial-dark', density: 'standard',
    dataMode: 'pending', aggregate: 'sum',
    fields: { entity: 'entity', time: 'time', value: 'value', target: 'target', year: 'previousYear', previous: 'previousPeriod' },
    filterScope: '', filterFields: { entity: 'entity', label: 'name', category: 'category', time: 'time' },
    interactionScope: '', timeScope: '', timeFilter: 'none', timeZone: 'Asia/Shanghai',
    updatedAt: '', staleAfterSeconds: 0,
    showTarget: true, showYear: true, showPrevious: true, showSparkline: true,
    positiveMeaning: 'neutral', showZoom: true, showBrush: true,
    dataset: dataJson,
    name: '默认标题', unit: '',
    showComparison: true, comparisonPosition: 'bottom', comparisonColor: '#52c41a',
    comparisonFontSize: 14, comparisonFormat: 'absolute,percent',
    showTrend: true, trendPosition: 'left', trendUpColor: '#52c41a', trendDownColor: '#ff4d4f', trendNoneColor: '#8c8c8c',
    titleColor: '#CDD2F8FF', valueColor: '#CDD2F8FF', backgroundColor: 'transparent', borderColor: '#1370fb80',
    titleFontSize: 18, valueFontSize: 24, trendFontSize: 20,
    titleFontWeight: 'bold', valueFontWeight: 'normal', padding: 20, spacing: 10,
    textAlign: 'center', verticalAlign: 'center', showBorder: false, borderWidth: 1, borderRadius: 4
};
export const attr = { x: 50, y: 50, w: 500, h: 300, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
