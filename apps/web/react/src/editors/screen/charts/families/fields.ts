import { color, lineTypes, number, select, symbols, text, toggle, unit, type ChartField } from '../schema';
import { hybridSeriesFields } from '../hybrids/fields';

export const pieFields = [
    number('startAngle', '起始角度', 90, -360, 360), number('padAngle', '扇区间距角度', 0, 0), toggle('clockwise', '顺时针绘制'),
    toggle('avoidLabelOverlap', '避免标签重叠', false), select('roseType', '玫瑰图模式', [['false', '关闭'], ['radius', '按半径'], ['area', '按面积']], 'false'),
    toggle('stillShowZeroSum', '零总量时显示扇区'), number('minAngle', '最小扇区角度', 0, 0), number('minShowLabelAngle', '最小标签角度', 0, 0),
    toggle('labelLine.show', '显示引导线', false), number('labelLine.length', '引导线一段长度', 20, 0), number('labelLine.length2', '引导线二段长度', 40, 0),
    color('labelLine.lineStyle.color', '引导线颜色', ''), number('labelLine.lineStyle.width', '引导线宽度', 1, 0),
    toggle('emphasis.disabled', '禁用悬浮高亮', false), toggle('emphasis.scale', '高亮时放大'), number('emphasis.scaleSize', '高亮放大距离', 10, 0),
    toggle('emphasis.label.show', '高亮显示标签'), number('emphasis.label.fontSize', '高亮标签字号', 40, 0), select('emphasis.label.fontWeight', '高亮标签字重', ['normal', 'bold', 'lighter', 'bolder'], 'bold')
];
export const scatterFields = [
    select('symbol', '标记形状', symbols), number('symbolSize', '标记大小', 12, 0), number('symbolRotate', '标记旋转', 0),
    number('datasetIndex', '数据集索引', 0, 0), unit('encode.x', 'X 维度', 0), unit('encode.y', 'Y 维度', 1),
    select('emphasis.focus', '高亮范围', [['none', '当前点'], ['self', '自身'], ['series', '整组']], 'series'),
    text('markArea.itemStyle.color', '包围区填充', 'transparent'), color('markArea.itemStyle.borderColor', '包围区边框色', ''),
    number('markArea.itemStyle.borderWidth', '包围区边框宽度', 1, 0), select('markArea.itemStyle.borderType', '包围区线型', lineTypes, 'dashed'),
    select('markPoint.symbol', '极值标记形状', symbols, 'pin'), number('markPoint.symbolSize', '极值标记大小', 50, 0),
    number('rippleEffect.period', '涟漪周期', 4, 0), number('rippleEffect.scale', '涟漪范围', 2.5, 0), select('rippleEffect.brushType', '涟漪绘制', [['fill', '填充'], ['stroke', '描边']], 'fill')
];
export const radarFields = [
    select('shape', '雷达形状', [['polygon', '多边形'], ['circle', '圆形']], 'polygon'),
    number('startAngle', '起始角度', 90), number('splitNumber', '分段数量', 5, 1),
    toggle('axisName.show', '显示指标名称'), color('axisName.color', '指标名称颜色', '#eeeeee'), number('axisName.fontSize', '指标名称字号', 12, 9), number('axisNameGap', '指标名称间距', 15),
    toggle('axisLine.show', '显示轴线'), color('axisLine.lineStyle.color', '轴线颜色', '#6e7079'), number('axisLine.lineStyle.width', '轴线宽度', 1, 0),
    toggle('axisTick.show', '显示刻度'), toggle('splitLine.show', '显示分割线'), number('splitLine.lineStyle.width', '分割线宽度', 1, 0), toggle('splitArea.show', '显示分区背景')
];
export const radarSeriesFields = [select('symbol', '标记形状', symbols), number('symbolSize', '标记大小', 4, 0),
    number('lineStyle.width', '线条宽度', 2, 0), select('lineStyle.type', '线条类型', lineTypes), { ...number('areaStyle.opacity', '区域不透明度', .1, 0, 1), step: .1 }];
export const funnelFields = [
    unit('left', '左侧位置', '10%'), unit('top', '顶部位置', 70), unit('right', '右侧位置'), unit('bottom', '底部位置'), unit('width', '图形宽度', '80%'), unit('height', '图形高度'),
    select('orient', '排列方向', [['vertical', '纵向'], ['horizontal', '横向']], 'vertical'),
    select('sort', '排序', [['descending', '倒三角'], ['ascending', '正三角'], ['none', '数据顺序']], 'descending'),
    select('funnelAlign', '对齐', [['left', '左侧'], ['center', '居中'], ['right', '右侧']], 'center'),
    number('min', '最小值', 0), { ...number('max', '最大值', 100), nullable: true }, unit('minSize', '最小宽度', '0%'), unit('maxSize', '最大宽度', '100%'),
    number('gap', '分段间距', 5, 0), toggle('labelLine.show', '显示引导线'), number('labelLine.length', '引导线长度', 20, 0), number('emphasis.label.fontSize', '高亮标签字号', 20, 0)
];
export const gaugeFields = [
    number('min', '最小值', 0), number('max', '最大值', 100), number('splitNumber', '分段数量', 10, 1),
    number('startAngle', '起始角度', 225), number('endAngle', '结束角度', -45), toggle('clockwise', '顺时针绘制'),
    toggle('progress.show', '显示进度'), number('progress.width', '进度宽度', 20, 0), toggle('progress.roundCap', '进度圆角', false), color('progress.itemStyle.color', '进度颜色', '#00d4e6'),
    number('axisLine.lineStyle.width', '背景环宽度', 20, 0),
    toggle('axisLabel.show', '显示刻度值'), color('axisLabel.color', '刻度值颜色', '#eeeeee'), number('axisLabel.fontSize', '刻度值字号', 14, 1), number('axisLabel.distance', '刻度值距离', 25), text('axisLabel.formatter', '刻度值模板'),
    toggle('axisTick.show', '显示小刻度'), number('axisTick.splitNumber', '小刻度分段', 5, 1), number('axisTick.length', '小刻度长度', 6, 0), color('axisTick.lineStyle.color', '小刻度颜色', '#42e5fb'), number('axisTick.lineStyle.width', '小刻度宽度', 1, 0),
    toggle('splitLine.show', '显示大刻度'), number('splitLine.length', '大刻度长度', 12, 0), color('splitLine.lineStyle.color', '大刻度颜色', '#42e5fb'), number('splitLine.lineStyle.width', '大刻度宽度', 2, 0),
    toggle('detail.show', '显示数值'), text('detail.formatter', '数值模板', '{value}%'), color('detail.color', '数值颜色', '#2af4ff'), number('detail.fontSize', '数值字号', 30, 1), toggle('detail.valueAnimation', '数值动画'),
    unit('detail.offsetCenter.0', '数值横向偏移', 0), unit('detail.offsetCenter.1', '数值纵向偏移', '70%'),
    toggle('pointer.show', '显示指针'), unit('pointer.length', '指针长度', '60%'), number('pointer.width', '指针宽度', 4, 0), color('pointer.itemStyle.color', '指针颜色', '#2af4ff'),
    toggle('anchor.show', '显示轴心'), number('anchor.size', '轴心大小', 10, 0), color('anchor.itemStyle.color', '轴心颜色', '#2af4ff'), toggle('title.show', '显示名称', false)
];
export const treeMapFields = [
    { ...number('leafDepth', '显示层级 (空为全部)', 1, 1), nullable: true }, select('roam', '平移缩放', [['false', '关闭'], ['true', '同时允许'], ['move', '仅平移'], ['scale', '仅缩放']], 'false'),
    select('nodeClick', '节点点击行为', [['zoomToNode', '进入节点'], ['false', '无'], ['link', '打开链接']], 'zoomToNode'),
    select('sort', '节点排序', [['desc', '降序'], ['asc', '升序'], ['false', '原始顺序']], 'desc'),
    unit('left', '左侧位置', 'center'), unit('top', '顶部位置', 'middle'), unit('width', '图形宽度', '80%'), unit('height', '图形高度', '80%'),
    number('visibleMin', '最小可见面积', 10, 0), number('childrenVisibleMin', '子节点最小可见面积', 0, 0), { ...number('squareRatio', '方块比例', .5, 0), step: .1 },
    number('itemStyle.gapWidth', '节点间距', 0, 0), number('itemStyle.borderWidth', '节点边框宽度', 0, 0), color('itemStyle.borderColor', '节点边框颜色', '#ffffff'),
    toggle('upperLabel.show', '显示父级标签', false), number('upperLabel.height', '父级标签高度', 20, 0), number('upperLabel.fontSize', '父级标签字号', 12, 1),
    toggle('breadcrumb.show', '显示面包屑'), number('breadcrumb.height', '面包屑高度', 22, 0),
    color('emphasis.itemStyle.borderColor', '高亮边框颜色', '#ffffff'), number('emphasis.itemStyle.borderWidth', '高亮边框宽度', 2, 0)
];
export function fieldsForSeries(type: string): ChartField[] {
    return ({ pie: pieFields, scatter: scatterFields, effectScatter: scatterFields, radar: radarSeriesFields, funnel: funnelFields, gauge: gaugeFields, treemap: treeMapFields } as Record<string, ChartField[]>)[type] || hybridSeriesFields[type] || [];
}
