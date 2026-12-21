export type FieldPath = (string | number)[];
export interface ChartField {
    path: string;
    label: string;
    kind: 'text' | 'number' | 'unit' | 'switch' | 'color' | 'select' | 'padding';
    fallback?: string | number | boolean;
    min?: number;
    max?: number;
    step?: number;
    precision?: number;
    nullable?: boolean;
    numericString?: boolean;
    solidOnly?: boolean;
    options?: { value: string; label: string }[];
}

const field = (path: string, label: string, kind: ChartField['kind'], extra: Partial<ChartField> = {}): ChartField => ({ path, label, kind, ...extra });
export const text = (path: string, label: string, fallback = '') => field(path, label, 'text', { fallback });
export const number = (path: string, label: string, fallback = 0, min?: number, max?: number) => field(path, label, 'number', { fallback, min, max });
export const unit = (path: string, label: string, fallback: string | number = '') => field(path, label, 'unit', { fallback });
export const toggle = (path: string, label: string, fallback = true) => field(path, label, 'switch', { fallback });
export const color = (path: string, label: string, fallback = '#b9b8ce') => field(path, label, 'color', { fallback });
export const select = (path: string, label: string, values: (string | [string, string])[], fallback?: string) =>
    field(path, label, 'select', { fallback: fallback ?? (typeof values[0] === 'string' ? values[0] : values[0]?.[0]), options: values.map(value => typeof value === 'string' ? { value, label: value } : { value: value[0], label: value[1] }) });

export const lineTypes: [string, string][] = [['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线']];
export const fontWeights: [string, string][] = [['normal', '常规'], ['bold', '加粗'], ['lighter', '细体'], ['bolder', '更粗']];
export const symbols: [string, string][] = [['circle', '圆形'], ['rect', '矩形'], ['roundRect', '圆角矩形'], ['triangle', '三角形'], ['diamond', '菱形'], ['pin', '标记'], ['arrow', '箭头'], ['none', '无']];
export const labelPositions = ['top', 'left', 'right', 'bottom', 'inside', 'insideLeft', 'insideRight', 'insideTop', 'insideBottom', 'insideTopLeft', 'insideTopRight', 'insideBottomLeft', 'insideBottomRight', 'outside', 'center'];

export const basicFields = [
    color('backgroundColor', '背景颜色', 'rgba(0,0,0,0)'),
    toggle('animation', '入场动画'), number('animationDuration', '动画时长 (ms)', 1000, 0),
    number('animationDelay', '动画延迟 (ms)', 0, 0), number('animationDurationUpdate', '更新时长 (ms)', 300, 0),
    select('animationEasing', '动画曲线', ['linear', 'cubicIn', 'cubicOut', 'cubicInOut', 'elasticOut', 'bounceOut', 'quadraticOut', 'quarticOut'], 'cubicOut'),
    number('mixed25D.topN', '显示前 N 项 (0 为全部)', 0, 0),
    color('mixed25D.colors.text', '统一文字颜色'), color('mixed25D.colors.line', '统一线条颜色', '#666666')
];
export const axisFields = [
    toggle('show', '显示坐标轴'), text('name', '轴标题'),
    select('type', '坐标轴类型', [['category', '类目轴'], ['value', '数值轴'], ['time', '时间轴'], ['log', '对数轴']], 'value'),
    select('position', '轴位置', ['top', 'bottom', 'left', 'right'], 'bottom'),
    toggle('inverse', '反向排列', false), number('offset', '轴偏移', 0),
    color('nameTextStyle.color', '标题颜色'), number('nameTextStyle.fontSize', '标题字号', 12, 8),
    number('nameGap', '标题间距', 15, 5), select('nameLocation', '标题位置', [['start', '起点'], ['middle', '中间'], ['end', '终点']], 'end'),
    toggle('axisLine.show', '显示轴线'), color('axisLine.lineStyle.color', '轴线颜色'), number('axisLine.lineStyle.width', '轴线宽度', 1, 1),
    select('axisLine.lineStyle.type', '轴线类型', lineTypes), toggle('axisLine.onZero', '轴线位于零值'),
    toggle('axisTick.show', '显示刻度'), toggle('axisTick.alignWithLabel', '刻度与标签对齐', false),
    number('axisTick.length', '刻度长度', 5, 1), color('axisTick.lineStyle.color', '刻度颜色'), number('axisTick.lineStyle.width', '刻度宽度', 1, 0),
    toggle('axisLabel.show', '显示标签'), color('axisLabel.color', '标签颜色'), number('axisLabel.fontSize', '标签字号', 12, 8),
    number('axisLabel.rotate', '标签旋转角度', 0, -90, 90), number('axisLabel.margin', '标签间距', 8, 0),
    unit('axisLabel.interval', '标签间隔', 'auto'), text('axisLabel.formatter', '标签模板'),
    toggle('axisLabel.__textWrap.enabled', '启用折行', false),
    select('axisLabel.__textWrap.englishMode', '英文计数方式', [['char', '按字符'], ['word', '按单词']], 'char'),
    number('axisLabel.__textWrap.perLine', '每行字词数', 6, 1, 999), toggle('axisLabel.__textWrap.vertical', '竖排显示', false),
    number('axisLabel.__textWrap.verticalColumnSize', '竖排每列字数', 6, 1, 999), number('axisLabel.__textWrap.columnGap', '列间隔 (空格)', 1, 0, 20),
    unit('min', '最小值 (留空自动)'), unit('max', '最大值 (留空自动)'), unit('interval', '刻度间隔 (留空自动)'),
    number('splitNumber', '分隔段数', 5, 1), toggle('scale', '数值范围自适应', false),
    toggle('splitLine.show', '显示分割线'), color('splitLine.lineStyle.color', '分割线颜色', 'rgba(255,255,255,0.1)'),
    number('splitLine.lineStyle.width', '分割线宽度', 1, 1), select('splitLine.lineStyle.type', '分割线类型', lineTypes)
];
export const legendFields = [
    toggle('show', '显示图例'), select('type', '展示模式', [['scroll', '滚动翻页'], ['plain', '自动换行']], 'scroll'),
    unit('left', '左右位置', 'center'), unit('top', '上下位置', 'top'),
    select('orient', '排列方向', [['horizontal', '横向'], ['vertical', '纵向']], 'horizontal'),
    select('icon', '图例图标', [['auto', '跟随系列'], ['line', '折线'], ...symbols]),
    { ...number('itemWidth', '图标宽度', 25, 1, 100), nullable: true }, { ...number('itemHeight', '图标高度', 14, 1, 100), nullable: true }, { ...number('itemGap', '图例间距', 10, 0), nullable: true },
    select('selectedMode', '选择模式', [['true', '多选'], ['single', '单选'], ['false', '禁止选择']], 'true'),
    number('textStyle.fontSize', '字体大小', 12, 1), color('textStyle.color', '字体颜色'), select('textStyle.fontWeight', '字体粗细', fontWeights)
];
export const visualMapFields = [
    toggle('show', '显示视觉映射'), number('min', '最小值'), number('max', '最大值', 100),
    select('orient', '放置方向', [['horizontal', '横向'], ['vertical', '纵向']], 'vertical'),
    number('itemWidth', '控制块宽度', 20, 5), number('itemHeight', '控制块高度', 140, 5),
    toggle('inverse', '反转映射', false), toggle('realtime', '拖拽时实时更新'),
    { ...unit('left', '偏移 X'), step: 10 }, { ...unit('top', '偏移 Y'), step: 10 }
];
export const tooltipFields = [
    toggle('show', '显示提示框'), select('trigger', '触发类型', [['axis', '坐标轴'], ['item', '数据项'], ['none', '不触发']], 'axis'),
    select('triggerOn', '触发条件', [['mousemove', '鼠标悬浮'], ['click', '点击'], ['mousemove|click', '悬浮或点击'], ['none', '手动触发']], 'mousemove'),
    select('axisPointer.type', '指示器', [['line', '直线'], ['shadow', '阴影'], ['cross', '十字'], ['none', '无']], 'line'),
    toggle('confine', '限制在图表内', false), toggle('enterable', '允许进入提示框', false),
    color('backgroundColor', '背景颜色', 'rgba(0,0,0,0.85)'), color('borderColor', '边框颜色', '#333333'), { ...number('borderWidth', '边框宽度', 1, 0, 10), nullable: true },
    field('padding', '内边距', 'padding', { fallback: 5, min: 0, max: 50 }), color('textStyle.color', '文字颜色', '#ffffff'), { ...number('textStyle.fontSize', '字体大小', 12, 8, 36), nullable: true },
    text('formatter', '提示模板'), text('unit', '数值单位')
];
export const titleFontWeights: [string, string][] = [['normal', '正常'], ['bold', '粗体'], ['bolder', '较粗'], ['lighter', '较细'], ...Array.from({ length: 9 }, (_, index): [string, string] => [String((index + 1) * 100), String((index + 1) * 100)])];
export const titleFields = [
    toggle('show', '显示标题', false), text('text', '标题内容'), text('subtext', '副标题'),
    { ...unit('left', '左右位置', 'center'), options: [{ value: 'left', label: '居左' }, { value: 'center', label: '居中' }, { value: 'right', label: '居右' }] },
    { ...unit('top', '上边距', 'top'), options: [{ value: 'top', label: '顶部' }, { value: 'middle', label: '居中' }, { value: 'bottom', label: '底部' }] }, unit('right', '右边距'), unit('bottom', '下边距'),
    color('textStyle.color', '标题颜色', '#ffffff'), { ...number('textStyle.fontSize', '标题字号', 18, 8, 72), nullable: true }, select('textStyle.fontWeight', '标题粗细', titleFontWeights, 'bold'),
    color('subtextStyle.color', '副标题颜色', '#aaaaaa'), { ...number('subtextStyle.fontSize', '副标题字号', 12, 8, 48), nullable: true }, select('subtextStyle.fontWeight', '副标题粗细', titleFontWeights, 'normal'), { ...number('itemGap', '主副标题间距', 10, 0, 50), nullable: true },
    text('link', '标题链接'), select('target', '链接打开方式', [['blank', '新窗口'], ['self', '当前窗口']], 'blank')
];
export const gridFields = [
    unit('left', '左边距', '8%'), unit('right', '右边距', '15%'), unit('top', '上边距', '60'), unit('bottom', '下边距', '60'),
    toggle('containLabel', '包含坐标轴标签'), toggle('show', '显示边框', false), color('backgroundColor', '网格背景', 'transparent'),
    color('borderColor', '边框颜色', '#cccccc'), number('borderWidth', '边框宽度', 1, 0)
];

export const labelFields = [toggle('label.show', '展示标签'), text('label.formatter', '标签模板'),
    number('label.fontSize', '标签字号', 12, 1), color('label.color', '标签颜色', '#ffffff'), select('label.position', '标签位置', labelPositions, 'top'),
    select('label.fontWeight', '标签粗细', fontWeights), number('label.rotate', '标签旋转', 0), number('label.distance', '标签距离', 5),
    color('label.textBorderColor', '文字描边色', 'transparent'), number('label.textBorderWidth', '文字描边宽度', 0, 0)];

export { readPath, writePath } from '@w3d/screen-core';
