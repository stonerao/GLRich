import { color, number, select, text, toggle } from '../../schema';
import type { GLRoot } from './model';

const numeric = (path: string, label: string, fallback: number, min: number, max: number, step = 1) => ({ ...number(path, label, fallback, min, max), nullable: true, step });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });
export function glBasicFields(root: GLRoot) {
    const surface = root === 'surface3D';
    return {
        title: [toggle('show', '显示标题', false), text('text', '标题文字', surface ? '3D面积图' : '3D柱状图'), select('position', '标题位置', [['left', '左侧'], ['center', '居中'], ['right', '右侧']], 'left'), solid('color', '标题颜色', '#bcd3eb'), numeric('fontSize', '标题字号', 24, 12, 48)],
        viewControl: [toggle('autoRotate', '自动旋转', false), numeric('autoRotateSpeed', '旋转速度', 10, 1, 50), numeric('distance', '视距', surface ? 300 : 280, 100, surface ? 600 : 500, 10), numeric('alpha', '俯仰角', surface ? 30 : 25, 0, 90), numeric('beta', '旋转角', 40, 0, 360)],
        light: [numeric('mainIntensity', '主光强度', 1.2, 0, 3, 0.1), numeric('ambientIntensity', '环境光强度', surface ? 0.4 : 0.3, 0, 1, 0.1), toggle('shadow', '显示阴影')],
        postEffect: [toggle('enable', '启用后处理'), toggle('bloom', '泛光效果', false), toggle('ssao', '环境光遮蔽')]
    };
}
export const glSeriesFields = {
    barStyle: [numeric('barSize', '柱体大小', 15, 5, 50), numeric('bevelSize', '倒角大小', 0.5, 0, 5, 0.1), numeric('opacity', '透明度', 0.9, 0.1, 1, 0.1), select('shading', '着色方式', [['lambert', 'Lambert'], ['color', '纯色'], ['realistic', '真实感']], 'lambert')],
    surfaceStyle: [toggle('wireframe', '显示网格线'), solid('wireframeColor', '网格线颜色', 'rgba(255, 255, 255, 0.3)'), numeric('wireframeWidth', '网格线宽度', 1, 0.5, 5, 0.5), numeric('opacity', '透明度', 0.9, 0.1, 1, 0.1), select('shading', '着色方式', [['color', '纯色'], ['lambert', 'Lambert'], ['realistic', '真实感']], 'color')],
    interpolation: [toggle('enable', '启用插值'), numeric('resolution', '插值精度', 50, 10, 100, 5)],
    visualMap: [toggle('show', '显示图例'), select('orient', '图例位置', [['vertical', '垂直'], ['horizontal', '水平']], 'vertical')]
};
