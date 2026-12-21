import type { TriggerDefinition, TriggerParamDefinition } from '../parameters/interact.js';

const context: TriggerParamDefinition[] = [
    { key: 'mapId', label: '当前地图', type: 'string' },
    { key: 'level', label: '当前层级', type: 'number' },
    { key: 'path', label: '下钻路径', type: 'array' }
];
const area: TriggerParamDefinition[] = [
    { key: 'id', label: '区域引用', type: 'string' },
    { key: 'regionKey', label: '区域业务键', type: 'string' },
    { key: 'name', label: '区域名称', type: 'string' },
    { key: 'properties', label: '区域属性', type: 'object' },
    { key: 'value', label: '绑定数值', type: 'number' }
];
const navigation: TriggerParamDefinition[] = [
    { key: 'from', label: '来源地图', type: 'object' },
    { key: 'to', label: '目标地图', type: 'object' }
];
function trigger(key: string, label: string, params: TriggerParamDefinition[] = []): TriggerDefinition {
    return { key, label, category: 'custom', params: [...context, ...params] };
}
export const svgMapTriggers = [
    trigger('onMouseDown', '区域单击', area), trigger('onDblClick', '区域双击', area),
    trigger('onMouseIn', '移入区域', area), trigger('onMouseOut', '移出区域', area),
    trigger('onSelected', '选中区域', area), trigger('unSelected', '取消选中区域', area),
    trigger('onCarousel', '轮播切换区域', area),
    trigger('onDrillDown', '下钻成功', navigation),
    trigger('onDrillBack', '返回上级地图', [...navigation, { key: 'index', label: '目标路径序号', type: 'number' }]),
    trigger('dataLoaded', '地图加载完成', [{ key: 'areaCount', label: '区域数量', type: 'number' }]),
    trigger('beforeEntrance', '地图入场开始'), trigger('afterEntrance', '地图入场结束')
];
