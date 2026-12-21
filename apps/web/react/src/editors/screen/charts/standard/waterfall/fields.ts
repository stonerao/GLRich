import { color, number, select, text, toggle } from '../../schema';

export const waterfallFields = {
    global: [{ ...number('barWidth', '柱体宽度', 15, 1, 100), nullable: true }, text('barGap', '柱间距', '30%')],
    colors: [toggle('useCustomColors', '使用自定义颜色', false), color('positiveColor', '正值颜色', '#36d399'), color('negativeColor', '负值颜色', '#ff6b6b'), color('totalColor', '总计颜色', '#1890ff')],
    label: [toggle('labelShow', '显示标签'), { ...number('labelFontSize', '标签大小', 12, 1), nullable: true }, color('labelColor', '标签颜色', '#fff'), select('labelPosition', '标签位置', [['top', '顶部'], ['left', '左侧'], ['right', '右侧'], ['bottom', '底部'], ['inside', '内部'], ['insideLeft', '内部左侧'], ['insideRight', '内部右侧'], ['insideTop', '内部顶部'], ['insideBottom', '内部底部']], 'top')],
    total: [toggle('showTotal', '显示总计'), text('totalLabel', '总计标签', '总计'), select('totalPosition', '总计位置', [['start', '开始'], ['end', '结束']], 'end')]
};
