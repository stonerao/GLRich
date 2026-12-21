import { color, number, select, text, toggle } from '../../schema';

const numeric = (path: string, label: string, fallback: number, min?: number, max?: number, step?: number) => ({ ...number(path, label, fallback, min, max), nullable: true, step });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });
export const areaBasicFields = {
    depth: [numeric('depth', '深度', 8, 0, 30, 1), numeric('angle', '倾斜角度', 60, 0, 90, 5)],
    line: [numeric('lineWidth', '线宽', 2, 1, 10, 1), toggle('smooth', '平滑曲线')],
    tooltip: [toggle('show', '显示'), solid('backgroundColor', '背景颜色', 'rgba(0, 0, 0, 0.85)'), numeric('borderWidth', '边线粗细', 1, 0), solid('borderColor', '边线颜色', '#000000'), numeric('padding', '内边距', 8, 0), solid('textColor', '字体颜色', '#ffffff'), numeric('fontSize', '字体大小', 12, 8), text('valueSuffix', '值后缀')]
};
export const areaSeriesFields = {
    line: [numeric('lineWidth', '线宽', 2, 1, 10), toggle('smooth', '平滑曲线')],
    area: [toggle('showArea', '显示面积'), numeric('areaOpacity', '面积透明度', 0.5, 0, 1, 0.1)],
    point: [toggle('showPoint', '显示数据点'), numeric('pointSize', '点大小', 6, 2, 20), solid('pointColor', '点颜色', '#4a90d9'), select('pointStyle', '点样式', [['circle', '圆形'], ['rect', '方形']], 'circle')]
};
