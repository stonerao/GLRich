import { color, number, select, text, toggle } from '../../schema';
import { barAnimationOptions, barBasicFields } from '../bar/appearance/fields';
import { barEffectFields } from '../bar/Effects';

const numeric = (path: string, label: string, fallback: number, min?: number, step?: number) => ({ ...number(path, label, fallback, min), nullable: true, step });
export const mixedBasicFields = {
    title: barBasicFields.title.map(field => field.path === 'text' ? { ...field, fallback: '2.5D混合图' } : field),
    general: [select('barStyle', '柱体样式', [['cube', '立方体'], ['cylinder', '圆柱体']], 'cube'), select('topN', 'TOPN', [['none', '无'], ['top5', 'Top5'], ['top10', 'Top10']], 'none'), select('barWidthType', '柱体宽度类型', [['auto', '自适应'], ['fixed', '固定']], 'auto'), numeric('categoryGap', '不同类目柱间距', 30), text('barGap', '柱间距离'), select('animation', '入场动画', barAnimationOptions, 'linear'), numeric('animationDuration', '动画播放速率', 10, 1), toggle('line.smooth', '平滑折线', false)],
    tooltip: barBasicFields.tooltip
};
export const mixedEffectFields = {
    carousel: barEffectFields,
    particle: [toggle('enabled', '开启粒子'), numeric('count', '粒子数量', 30, 1), numeric('size', '粒子大小', 3, 1), numeric('speed', '运动速度', 1, 0.1, 0.1), { ...color('color', '粒子颜色', 'rgba(255, 255, 0, 0.9)'), solidOnly: true }]
};
