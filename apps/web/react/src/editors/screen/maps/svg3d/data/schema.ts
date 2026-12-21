import type { LayerData, LayerType } from '../layers/types';

export const layerTypes = [
    { value: 'pointMap', label: '标注点' },
    { value: 'migrateMap', label: '迁徙线' },
    { value: 'heatMap', label: '热力' },
    { value: 'barMap', label: '柱状' }
] as const satisfies readonly { value: LayerType; label: string }[];

interface LayerField {
    key: keyof LayerData['relation'];
    label: string;
    type: '文本' | '数字' | '文本 / 数字';
    usage: string;
}

const positionFields: LayerField[] = [
    { key: 'area', label: '所属区域', type: '文本 / 数字', usage: '区域名称或标识，可与坐标二选一' },
    { key: 'name', label: '名称', type: '文本', usage: '可选，用于标签和提示' },
    { key: 'longi', label: '经度 / X', type: '数字', usage: '用坐标定位时，与纬度同时绑定' },
    { key: 'lati', label: '纬度 / Y', type: '数字', usage: '用坐标定位时，与经度同时绑定' }
];
const destinations: LayerField[] = [
    { key: 'destArea', label: '目的区域', type: '文本 / 数字', usage: '终点区域名称或标识，可与终点坐标二选一' },
    { key: 'destName', label: '目的名称', type: '文本', usage: '可选，终点显示名称' },
    { key: 'destLongi', label: '目的经度', type: '数字', usage: '用坐标定位时，与目的纬度同时绑定' },
    { key: 'destLati', label: '目的纬度', type: '数字', usage: '用坐标定位时，与目的经度同时绑定' }
];
const measures: Record<LayerType, string> = {
    pointMap: '可选，可用于标注的数值、大小和着色',
    migrateMap: '可选，首个度量可用于迁徙线的大小和着色',
    heatMap: '必填，首个度量决定热力强度',
    barMap: '与高度至少绑定一项，首个度量作为数值'
};

export function layerFields(type: LayerType): LayerField[] {
    const measure: LayerField = { key: 'measure', label: '度量', type: '数字', usage: measures[type] };
    switch (type) {
        case 'migrateMap': return [...positionFields, ...destinations, measure];
        case 'heatMap': return [...positionFields, measure, { key: 'radius', label: '半径', type: '数字', usage: '可选，单行半径倍率，不能小于零' }];
        case 'barMap': return [...positionFields, measure, { key: 'height', label: '高度', type: '数字', usage: '与度量至少绑定一项，配置后优先用于柱高' }];
        default: return [...positionFields, measure];
    }
}
