import { color, number, select, text, toggle } from '../../../schema';

export const pieAnimationOptions: [string, string][] = [['none', '无'], ['bounce', '反弹'], ['elastic', '弹出'], ['circOut', '圆出'], ['linear', '线性'], ['quadOut', '二次输出'], ['sineOut', '正弦出'], ['cubicOut', '立方出']];
const numeric = (path: string, label: string, fallback: number, min?: number, max?: number, step = 1) => ({ ...number(path, label, fallback, min, max), nullable: true, step });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });

export const pieBasicFields = {
    title: [text('text', '内容', '2.5D饼图'), select('position', '位置', [['left', '居左'], ['center', '居中'], ['right', '居右']], 'left'), toggle('show', '显示', false), solid('color', '字体颜色', '#bcd3eb'), numeric('fontSize', '字体大小', 24, 8), select('fontWeight', '字体粗细', [['normal', '正常'], ['bold', '加粗']], 'normal'), numeric('left', '左边距', 30), numeric('top', '上边距', 15)],
    geometry: [numeric('radius', '半径', 120, 50, 500), numeric('innerRadius', '内半径', 40, 0, 400), numeric('depth', '厚度', 25, 5, 100), numeric('angle', '倾斜角度', 45, 0, 60), numeric('startAngle', '起始角度', -90, 0, 360)],
    position: [text('centerX', '中心X位置', '40%'), text('centerY', '中心Y位置', '50%'), select('animation', '入场动画', pieAnimationOptions, 'linear'), numeric('animationDuration', '动画播放速率', 10, 1)],
    tooltip: [toggle('show', '提示框显示'), select('trigger', '触发条件', [['hover', '鼠标悬浮'], ['click', '点击']], 'hover'), solid('backgroundColor', '背景颜色', 'rgba(0, 0, 0, 0.85)'), numeric('borderWidth', '边线粗细', 1, 0), solid('borderColor', '边线颜色', '#000000'), numeric('padding', '内边距', 5, 0), solid('textColor', '字体颜色', '#ffffff'), numeric('fontSize', '字体大小', 12, 8)]
};
export const pieSeriesFields = {
    geometry: [numeric('angle', '视角', 45, 0, 90), numeric('innerRadius', '内半径', 40, 0, 500), numeric('radius', '外半径', 120, 10, 500), numeric('sectorGap', '环块间隙', 0, 0, 20), numeric('depth', '饼块厚度', 25, 1, 100), text('centerX', '圆心横坐标', '40%'), text('centerY', '圆心纵坐标', '50%'), numeric('maxSectors', '最大扇形个数', 30, 1, 100), toggle('variableDepth', '饼块厚度可变', false)],
    border: [toggle('show', '显示边框', false), solid('color', '边框颜色', 'rgba(255, 255, 255, 0.3)'), numeric('width', '边框宽度', 1, 0, 10)]
};
export const pieEffectFields = [toggle('enabled', '自动轮播', false), numeric('interval', '轮播间隔', 2, 0.5, undefined, 0.5), text('highlightColor', '高亮颜色', 'auto'), solid('labelColor', '标签颜色', '#36383c'), numeric('labelFontSize', '标签字号', 12, 8)];
