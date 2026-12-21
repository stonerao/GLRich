import { color, number, select, toggle, unit, type ChartField } from '../schema';

export const hybridSeriesFields: Record<string, ChartField[]> = {
    graph: [select('layout', '关系图布局', [['none', '来源坐标'], ['circular', '环形'], ['force', '力引导']], 'none'), toggle('roam', '允许平移缩放', false), toggle('draggable', '允许拖动节点', false), number('symbolSize', '节点大小', 10, 0),
        select('lineStyle.color', '连线配色', [['source', '跟随起点'], ['target', '跟随终点']], 'source'), number('lineStyle.width', '连线宽度', 1, 0), { ...number('lineStyle.curveness', '连线曲率', .2, 0), step: .01 }, { ...number('lineStyle.opacity', '连线不透明度', .5, 0, 1), step: .1 },
        number('force.repulsion', '斥力因子', 100, 0), { ...number('force.gravity', '引力因子', .1, 0), step: .1 }, number('force.edgeLength', '节点距离', 30, 0), toggle('force.layoutAnimation', '迭代动画'), { ...number('force.friction', '节点速度衰减', .6, 0), step: .1 }],
    sankey: [select('orient', '流向方向', [['horizontal', '水平'], ['vertical', '垂直']], 'horizontal'), number('nodeWidth', '节点宽度', 20, 1), number('nodeGap', '节点间距', 8, 0),
        select('nodeAlign', '节点对齐', [['justify', '两端'], ['left', '起点'], ['right', '终点']], 'justify'), toggle('draggable', '允许拖动节点'), number('layoutIterations', '布局迭代次数', 32, 0),
        unit('left', '左侧位置'), unit('right', '右侧位置'), unit('top', '顶部位置'), unit('bottom', '底部位置'), { ...number('lineStyle.opacity', '流向不透明度', .4, 0, 1), step: .1 }, { ...number('lineStyle.curveness', '流向曲率', .5, 0, 1), step: .1 },
        select('lineStyle.color', '流向配色', [['source', '跟随起点'], ['target', '跟随终点'], ['gradient', '起终点渐变']], 'source'), select('emphasis.focus', '高亮范围', [['none', '关闭'], ['self', '自身'], ['adjacency', '相邻节点'], ['trajectory', '完整流向']], 'adjacency')],
    heatmap: [number('progressive', '渐进绘制批量', 1000, 0), number('blurSize', '模糊大小', 30, 0), number('pointSize', '点大小', 20, 0),
        color('emphasis.itemStyle.borderColor', '高亮边框颜色', '#333333'), number('emphasis.itemStyle.borderWidth', '高亮边框宽度', 1, 0), number('emphasis.itemStyle.shadowBlur', '高亮阴影', 10, 0), color('emphasis.itemStyle.shadowColor', '高亮阴影颜色', '#000000')]
};
