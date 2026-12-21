import { color, number, select, text, toggle } from '../../../schema';

const numeric = (path: string, label: string, fallback: number, min?: number, max?: number, step?: number) => ({ ...number(path, label, fallback, min, max), nullable: true, step });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });
export const barAnimationOptions: [string, string][] = [['none', '无'], ['bounce', '反弹'], ['elastic', '弹出'], ['circOut', '圆出'], ['linear', '线性'], ['quadOut', '二次输出'], ['sineOut', '正弦出'], ['cubicOut', '立方出']];
export const barBasicFields = {
    title: [text('text', '内容', '2.5D柱状图'), select('position', '位置', [['left', '居左'], ['center', '居中'], ['right', '居右']], 'left'), toggle('show', '显示', false), solid('color', '字体颜色', '#bcd3eb'), numeric('fontSize', '字体大小', 24, 8), select('fontWeight', '字体粗细', [['normal', '正常'], ['bold', '加粗']], 'normal'), numeric('left', '左边距', 30), numeric('top', '上边距', 15)],
    layout: [select('direction', '方向', [['vertical', '纵向'], ['horizontal', '横向']], 'vertical'), numeric('barWidth', '柱体宽度', 20, 10, 100, 5), text('barGap', '柱子间距')],
    general: [select('barStyle', '柱体样式', [['cube', '立方体'], ['cylinder', '圆柱体']], 'cube'), select('barWidthType', '柱体宽度类型', [['auto', '自适应'], ['fixed', '固定']], 'auto'), numeric('categoryGap', '不同类目柱间距', 30), select('animation', '入场动画', barAnimationOptions, 'linear'), numeric('animationDuration', '动画播放速率', 10, 1)],
    depth: [numeric('depth', '深度', 15, 0, 50, 1), numeric('angle', '倾斜角度', 45, 0, 90, 5)],
    tooltip: [toggle('show', '提示框显示'), select('type', '提示框类型', [['all', '全部'], ['single', '单个']], 'all'), select('trigger', '触发条件', [['hover', '鼠标悬浮'], ['click', '点击']], 'hover'), solid('backgroundColor', '背景颜色', 'rgba(0, 0, 0, 0.85)'), numeric('borderWidth', '边线粗细', 1, 0), solid('borderColor', '边线颜色', '#000000'), numeric('padding', '内边距', 5, 0), solid('textColor', '字体颜色', '#ffffff'), numeric('fontSize', '字体大小', 12, 8), text('valueSuffix', '值后缀')]
};
