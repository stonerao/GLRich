import { readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartFields, type EditOption } from '../../../charts/Fields';
import { color, number, select, text, toggle, type ChartField } from '../../../charts/schema';

const labels: Record<string, string> = {
    fov: '视场角', position: '相机位置', target: '观察目标', pointShow: '显示边框粒子', pointColor: '粒子颜色', pointSize: '粒子大小', pointDensity: '粒子密度', pointTexture: '粒子纹理地址', isGlowBlending: '发光叠加混合', name: '名称', enabled: '启用', dimension: '筛选维度', layerTag: '图层标签', minValue: '分级最小值', maxValue: '分级最大值', minColor: '低值颜色', maxColor: '高值颜色', sublevel: '分级区间', condition: '条件规则',
    blockColor: '区块颜色', highLightColor: '高亮颜色', borderColor: '边界颜色', borderHLColor: '边界高亮', borderWidth: '边界宽度', borderStyle: '边界样式', outBorderColor: '外框颜色', outBorderWidth: '外框宽度', isHighlight: '允许高亮', blockTexture: '区块纹理地址', outBorderTexture: '外框纹理地址', textureHighlightMode: '纹理混合',
    showTags: '显示区域标签', multiTags: '允许多标签', fontColor: '文字颜色', fontHover: '悬浮文字颜色', fontSize: '字号', fontWeight: '字重',
    enablePan: '允许平移', enableZoom: '允许缩放', enableRotate: '允许旋转', suspend: '区块悬浮', shadow: '显示投影', shadowColor: '投影颜色', shadowRate: '投影深度', shadowType: '投影类型', shadowLayers: '投影层数', blockMouseDown: '区块聚焦', suspendHeight: '悬浮高度', layerTagLength: '图层标签长度', dataMatchType: '数据匹配', ueStyleType: '交互样式',
    enterMs: '移入时长（毫秒）', leaveMs: '移出时长（毫秒）', thickness: '底座厚度', gap: '底座间距',
    glowShow: '显示外发光', glowColor: '发光颜色', glowSize: '发光宽度（%）', glowIntensity: '发光强度', glowPlace: '发光位置', pointsAnimatShow: '显示边框粒子', pointsTexture: '粒子纹理', perTime: '周期（秒）', blending: '混合方式',
    type: '类型', offset: '偏移', xRatio: 'X 比例', yRatio: 'Y 比例', xOffset: 'X 偏移', yOffset: 'Y 偏移', placement: '放置方向', scalePattern: '按数据缩放', size: '大小', color: '颜色', hoverColor: '悬浮颜色', dynamic: '动效', isPlay: '播放', isRepeat: '循环',
    tags: '名称标签', valueTags: '数值标签', isShow: '显示', fontHoverColor: '悬浮颜色', verOffset: '垂直偏移', advanced: '高级标注', bottomColor: '底座颜色', bottomHoverColor: '底座悬浮颜色', bottomSize: '底座大小', lineShow: '显示引线',
    renderSetting: '数值着色', range: '值域', setRange: '启用分级', min: '最小值', max: '最大值', bgColor: '背景颜色', startPoint: '起点', endPoint: '终点', migLine: '迁徙线', style: '线条样式', blendStyle: '混合样式', angleRatio: '弯曲比例（0.4 时平面不偏转）', heightRatio: '高度比例', tailStyle: '尾迹样式', point: '移动点', angle: '角度',
    maximum: '最大值', minimum: '最小值', scopeRatio: '影响范围', maxcolor: '高值颜色', mincolor: '低值颜色', blurRadius: '模糊半径', opacity: '透明度', barWidth: '柱宽', barMaxHeight: '最大柱高', barColor: '柱颜色', barHoverColor: '悬浮柱颜色', showValue: '显示数值', valueColor: '数值颜色', valueFontSize: '数值字号', autoFilter: '自动筛选', show: '显示返回路径', x: '水平位置', y: '垂直位置', triggerEvent: '返回时触发事件'
};
type AtomicField = ChartField & { numericSelect?: boolean };
type NumericBounds = [number, number, number?];
const mapBounds: Record<string, Record<string, NumericBounds>> = {
    sceneStyle: { borderWidth: [.1, 5, .01] },
    controls: { shadowRate: [.1, 10, .1] },
    hoverMotion: { enterMs: [0, 2000, 10], leaveMs: [0, 2000, 10] },
    baseLayer: { thickness: [.05, 20, .05], gap: [0, 20, .05] },
    outerGlow: { glowSize: [0, 5, .05], glowIntensity: [0, 1, .05] }
};
const offsetBounds: Record<string, NumericBounds> = { 'offset.xRatio': [.1, 2, .1], 'offset.yRatio': [.1, 2, .1], 'offset.xOffset': [-200, 200], 'offset.yOffset': [-200, 200] };
const layerBounds: Record<string, Record<string, NumericBounds>> = {
    pointMap: { size: [1, 50, 1], 'tags.fontSize': [8, 48], 'valueTags.fontSize': [8, 48], 'valueTags.verOffset': [-50, 50] },
    migrateMap: { 'startPoint.size': [1, 20], 'endPoint.size': [1, 20], 'migLine.point.size': [1, 20] },
    heatMap: { scopeRatio: [.5, 3, .1], blurRadius: [10, 100, 5], opacity: [0, 1, .1] },
    barMap: { barWidth: [1, 50, 1], barMaxHeight: [10, 300, 10], valueFontSize: [8, 36] }
};
function fieldsOf(value: unknown, prefix = '', trail: string[] = [], layerType = '', mapSection = ''): AtomicField[] {
    if (mapSection === 'tags' && ['fontSize', 'fontSizeMode', 'fontSizeReference'].includes(prefix)) return [];
    if (Array.isArray(value) || value && typeof value === 'object') return Object.entries(value).flatMap(([key, entry]) => ['id', 'name', 'layerType', 'dataBinding', 'labelOffsets', 'levels', 'condition', 'sublevel'].includes(key) ? [] : fieldsOf(entry, prefix ? prefix + '.' + key : key, [...trail, /^\d+$/u.test(key) ? ['position', 'target'].includes(prefix) ? ['X', 'Y', 'Z'][Number(key)] : String(Number(key) + 1) : labels[key] || key], layerType, mapSection));
    const label = mapSection === 'baseLayer' && prefix === 'color' ? '底座颜色' :
        mapSection === 'baseLayer' && prefix === 'enabled' ? '显示地形底座' : trail.join(' · ');
    const key = prefix.split('.').at(-1) || '';
    let choices: [string, string][] | undefined;
    if (key === 'fontWeight') choices = [['0', '默认'], ['1', '常规'], ['2', '加粗']];
    else if (key === 'blockMouseDown') choices = [['0', '无'], ['1', '单击聚焦'], ['2', '双击聚焦']];
    else if (key === 'shadowType') choices = [['0', '整体投影'], ['1', '多层投影']];
    else if (key === 'shadowLayers') choices = [['2', '两层'], ['3', '三层']];
    else if (mapSection === 'outerGlow' && key === 'glowPlace') choices = [['1', '顶面'], ['2', '底部'], ['3', '顶面与底部']];
    else if (key === 'textureHighlightMode') choices = [['1', '高亮'], ['2', '融合']];
    else if (key === 'placement') choices = [['1', '立放'], ['2', '平放']];
    else if (prefix === 'migLine.style') choices = [['0', '虚线'], ['1', '实线']];
    else if (key === 'type' && prefix.includes('dynamic.')) choices = [['0', '无'], ['1', '旋转'], ['2', '浮动']];
    else if (key === 'type' && typeof value === 'number') choices = [['0', '普通'], ['1', '高级']];
    if (choices) return [{ ...select(prefix, label, choices, String(value)), numericSelect: typeof value === 'number' }];
    if (typeof value === 'boolean') return [toggle(prefix, label, value)];
    if (layerType === 'migrateMap' && ['migLine.angleRatio', 'migLine.heightRatio'].includes(prefix)) return [{ ...number(prefix, label, parseFloat(String(value)), .1, 1), step: .1, numericString: true }];
    const bounds = layerType ? layerBounds[layerType]?.[prefix] || offsetBounds[prefix] : mapBounds[mapSection]?.[prefix];
    if (typeof value === 'number' && bounds) return [{ ...number(prefix, label, value, bounds[0], bounds[1]), step: bounds[2] }];
    if (typeof value === 'number' && prefix === 'dynamic.perTime') return [{ ...number(prefix, label, value, .5, 10), step: .1 }];
    if (typeof value === 'number' && prefix === 'migLine.dynamic.perTime') return [{ ...number(prefix, label, value, 1, 10), step: .1 }];
    if (typeof value === 'number') return [number(prefix, label, value, key === 'fov' ? 1 : key === 'opacity' ? 0 : undefined, key === 'fov' ? 179 : key === 'opacity' ? 1 : undefined)];
    if (typeof value === 'string' && /^(?:#|rgba?\()/iu.test(value)) return [{ ...color(prefix, label, value), solidOnly: true }];
    return typeof value === 'string' ? [text(prefix, label, value)] : [];
}
export function AtomicMapFields({ option, edit, defaults, prefix }: { option: DataRecord; edit: EditOption; defaults: unknown; prefix: (string | number)[] }) {
    const fields = fieldsOf(defaults, '', [], String(record(defaults).layerType || ''), String(prefix.at(-1) || ''));
    const numericFields = fields.filter(field => field.numericSelect).map(field => ({ field, path: [...prefix, ...field.path.split('.').map(key => /^\d+$/u.test(key) ? Number(key) : key)] }));
    return <ChartFields option={option} prefix={prefix} fields={fields} edit={update => edit(draft => {
        const previous = numericFields.map(({ path }) => readPath(draft, path));
        update(draft);
        numericFields.forEach(({ field, path }, index) => { const value = readPath(draft, path); if (!Object.is(value, previous[index]) && typeof value === 'string' && field.options?.some(item => item.value === value)) writePath(draft, path, Number(value)); });
    })} />;
}
export const mapFieldLabels = labels;
