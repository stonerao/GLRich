import { color, number, select, text, toggle, type ChartField } from '../../../schema';

const numeric = (path: string, label: string, min?: number, max?: number, step?: number): ChartField => ({ ...number(path, label, 0, min, max), fallback: undefined, nullable: true, step });
const solid = (path: string, label: string): ChartField => ({ ...color(path, label), fallback: undefined, solidOnly: true });
const choice = (path: string, label: string, options: [string, string][]): ChartField => ({ ...select(path, label, options), fallback: undefined });
const flag = (path: string, label: string): ChartField => ({ ...toggle(path, label), fallback: undefined });
const borderTypes: [string, string][] = [['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线']];
export const mixedSeriesFields = {
    general: [choice('type', '显示类型', [['bar', '柱状'], ['line', '折线']]), choice('yAxisIndex', '所属Y轴', [['0', 'Y轴左'], ['1', 'Y轴右']])],
    fixed: [numeric('barWidth', '柱体宽度', 1), numeric('barDepth', '柱体长度', 1)],
    border: [choice('borderType', '边框线类型', borderTypes), numeric('borderWidth', '边框线大小', 0), solid('borderColor', '边框颜色')],
    particle: [flag('showParticle', '是否显示粒子'), choice('particleStyle', '粒子样式', [['circle', '圆形'], ['rect', '方形'], ['star', '星形']]), solid('particleColor', '粒子颜色'), numeric('particleSize', '粒子大小', 1, 10, 0.5), numeric('particleMinSpeed', '最小速率', 0.1, undefined, 0.1), numeric('particleMaxSpeed', '最大速率', 0.1, undefined, 0.1)],
    line: [numeric('lineWidth', '线条宽度', 1), choice('symbol', '拐点图形', [['none', '无'], ['circle', '实圆形'], ['rect', '方形'], ['triangle', '三角形'], ['diamond', '菱形'], ['emptyCircle', '空心圆形'], ['emptyRect', '空心方形'], ['emptyTriangle', '空心三角形'], ['emptyDiamond', '空心菱形'], ['pin', '标注'], ['arrow', '箭头']]), numeric('symbolSize', '拐点大小', 0), flag('showArea', '显示面积'), choice('borderType', '边框线类型', borderTypes)],
    label: [flag('showLabel', '是否显示标签'), solid('labelColor', '标签字体颜色'), numeric('labelFontSize', '标签字体大小', 8), choice('labelFontWeight', '标签字体粗细', [['normal', '正常'], ['bold', '加粗']]), choice('labelPosition', '标签位置', [['top', '顶部'], ['bottom', '底部'], ['left', '左侧'], ['right', '右侧'], ['inside', '内部'], ['insideTop', '内部顶部'], ['insideBottom', '内部底部']])],
    unit: [text('valueSuffix', '提示框单位')],
    threshold: [flag('showThreshold', '显示阈值线'), numeric('thresholdValue', '阈值'), solid('thresholdColor', '阈值线颜色')]
};
