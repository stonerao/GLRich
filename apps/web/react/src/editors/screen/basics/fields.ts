import type { ValueFieldDefinition } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';

export interface OptionField extends ValueFieldDefinition { path: string; fallback?: unknown }
export interface OptionSection { title: string; fields: OptionField[] }
const field = (path: string, label: string, kind: OptionField['kind'], fallback?: unknown, extra: Partial<OptionField> = {}): OptionField => ({ path, label, kind, fallback, ...extra });
const text = (path: string, label: string, fallback = '') => field(path, label, 'text', fallback);
const number = (path: string, label: string, fallback = 0, min?: number, max?: number) => field(path, label, 'number', fallback, { min, max });
const color = (path: string, label: string, fallback = '#ffffff') => field(path, label, 'color', fallback);
const toggle = (path: string, label: string, fallback = false) => field(path, label, 'boolean', fallback);
const select = (path: string, label: string, values: (string | [string, string])[], fallback?: string) => field(path, label, 'select', fallback || (typeof values[0] === 'string' ? values[0] : values[0][0]),
    { options: values.map(item => typeof item === 'string' ? { value: item, label: item } : { value: item[0], label: item[1] }) });
const weights: [string, string][] = [['normal', '常规'], ['bold', '加粗'], ['lighter', '细体'], ['bolder', '更粗']];
const alignment: [string, string][] = [['left', '左对齐'], ['center', '居中'], ['right', '右对齐'], ['justify', '两端对齐']];
const fit = select('fit', '适应方式', [['contain', '完整显示'], ['cover', '铺满裁切'], ['fill', '拉伸'], ['none', '原始尺寸'], ['scale-down', '仅缩小']], 'contain');
const shadow = [toggle('showShadow', '显示阴影', true), number('hShadow', '水平偏移'), number('vShadow', '垂直偏移'), number('blurShadow', '模糊半径', 8, 0), color('colorShadow', '阴影颜色', '#0075ff')];
const affix = (side: 'prefix' | 'suffix'): OptionSection => ({ title: side === 'prefix' ? '前缀' : '后缀', fields: [text(side + 'Text', '文字内容'), color(side + 'Color', '文字颜色'), color(side + 'ColorEnd', '渐变终色', ''),
    number(side + 'ColorAngle', '渐变角度', 90), number(side + 'Size', '字号', 20, 1), number(side + 'Gap', '间距', 4), toggle(side + 'Bold', '加粗'), toggle(side + 'Italic', '倾斜'), number(side + 'OffsetY', '垂直偏移')] });
const baseFont = [text('fontFamily', '字体名称'), text('fontId', '字体资源 ID'), number('fontSize', '字号', 20, 1), color('fontColor', '文字颜色'), select('fontWeight', '字体粗细', weights), select('textAlign', '文字对齐', alignment.slice(0, 3), 'center')];

export function basicSections(key: string, option: DataRecord): OptionSection[] {
    if (key === 'TextCommon') return [
        { title: '文本内容', fields: [field('dataset', '文本内容', 'multiline', ''), text('link', '链接地址'), select('linkHead', '链接协议', ['http://', 'https://'], 'http://')] },
        { title: '字体与排版', fields: [...baseFont, color('fontColorEnd', '渐变终色', ''), number('fontColorAngle', '渐变角度', 90), select('fontStyle', '字体样式', [['normal', '正常'], ['italic', '倾斜']], 'normal'), number('letterSpacing', '字间距', 5), select('writingMode', '文字方向', [['horizontal-tb', '横排'], ['vertical-rl', '竖排']]), number('paddingX', '水平内边距', 10), number('paddingY', '垂直内边距', 10)] },
        { title: '背景与边框', fields: [color('backgroundColor', '背景颜色', '#00000000'), color('borderColor', '边框颜色'), number('borderWidth', '边框宽度', 0, 0), number('borderRadius', '圆角', 5, 0)] }, affix('prefix'), affix('suffix')
    ];
    if (key === 'TextParagraph') return [
        { title: '文本内容', fields: [field('dataset', '段落内容', 'multiline', ''), toggle('visible', '显示段落', true)] },
        { title: '字体与排版', fields: [...baseFont.filter(item => item.path !== 'textAlign').map(item => item.path === 'fontSize' ? { ...item, fallback: 12 } : item), select('textAlign', '文字对齐', alignment, 'left'), number('lineHeight', '行高', 20, 1), select('verticalAlign', '垂直对齐', [['flex-start', '居上'], ['center', '居中'], ['flex-end', '居下']], 'flex-start'), toggle('showEllipsis', '溢出省略'), toggle('showScrollbar', '显示滚动条', true)] },
        { title: '背景与边框', fields: [color('backgroundColor', '背景颜色', 'transparent'), text('backgroundImage', '背景图片地址'), color('borderColor', '边框颜色', '#5e6975'), number('borderWidth', '边框宽度', 1, 0)] },
        { title: '动效', fields: [select('animationType', '动画类型', [['none', '无'], ['scrollUp', '向上平移'], ['scrollDown', '向下平移'], ['marquee', '循环滚动']], 'none'), number('animationSpeed', '速度 (px/s)', 50, 1), number('animationDelay', '延迟 (ms)', 0, 0)] }
    ];
    if (key === 'TextGradient') return [{ title: '渐变文本', fields: [field('dataset', '文本内容', 'multiline', ''), number('size', '字号', 20, 1), color('gradient.from', '起始颜色', '#0000ffff'), color('gradient.to', '终止颜色', '#00ff00ff'), number('gradient.deg', '渐变角度', 45)] }];
    if (key === 'TextBarrage') return [{ title: '弹幕文字', fields: [text('dataset', '文本内容'), number('fontSize', '字号', 32, 1), color('fontColor', '文字颜色'), select('fontWeight', '字体粗细', weights), number('letterSpacing', '字间距', 5)] }, { title: '动画', fields: [number('animationSpeed', '速度 (px/s)', 50, 1), number('animationTime', '延迟 (s)', 0, 0)] }, { title: '阴影', fields: shadow }];
    if (key === 'Image') {
        const type = String(record(option.animation).type || 'none');
        return [{ title: '图片', fields: [text('dataset', '图片地址'), fit, number('borderRadius', '圆角', 10, 0), toggle('eventPenetrate', '事件穿透')] },
            { title: '动效', fields: [select('animation.type', '动画类型', [['none', '无'], ['blink', '闪烁'], ['bounce', '跳动'], ['rotate', '旋转']], 'none'),
                ...type === 'blink' ? [number('animation.blink.speed', '闪烁周期 (ms)', 1000, 1)] : [],
                ...type === 'bounce' ? [select('animation.bounce.direction', '跳动方向', [['vertical', '上下'], ['horizontal', '左右']]), number('animation.bounce.startPosition', '开始位置', 0), number('animation.bounce.endPosition', '结束位置', 50), number('animation.bounce.duration', '周期 (s)', 1, .01), toggle('animation.bounce.loop', '循环播放', true)] : [],
                ...type === 'rotate' ? [select('animation.rotate.direction', '旋转方向', [['clockwise', '顺时针'], ['counterclockwise', '逆时针']]), number('animation.rotate.tiltAngle', '倾斜角度'), number('animation.rotate.duration', '周期 (s)', 1, .01), toggle('animation.rotate.loop', '循环播放', true)] : []] }];
    }
    if (key === 'ImageCarousel') return [{ title: '轮播设置', fields: [toggle('autoplay', '自动播放', true), number('interval', '播放间隔 (ms)', 5000, 0), number('slidesPerview', '每页图片数', 1, 1), select('direction', '方向', [['horizontal', '横向'], ['vertical', '纵向']]), toggle('draggable', '拖动切换', true), toggle('centeredSlides', '居中显示'), select('effect', '过渡效果', [['slide', '平移'], ['fade', '淡入淡出'], ['card', '卡片'], ['custom', '无过渡']]), toggle('showDots', '显示指示点', true), select('dotType', '指示点样式', [['dot', '圆点'], ['line', '线条']]), select('dotPlacement', '指示点位置', ['top', 'bottom', 'left', 'right'], 'bottom'), toggle('showArrow', '显示箭头'), fit] }];
    if (key === 'Iframe') return [{ title: '嵌入网页', fields: [text('dataset', '网页地址'), number('borderRadius', '圆角', 10, 0)] }];
    if (key === 'Video' || key === 'FlvPlayer') return [
        { title: '视频资源', fields: [text('dataset', '视频地址'), text('poster', '封面地址'), ...(key === 'Video' ? [select('videoType', '视频协议', [['file', '媒体文件'], ['hls', 'HLS']], 'file')] : [toggle('live', '直播流', true), toggle('editorAutoPlay', '编辑器自动连接')]), fit, number('borderRadius', '圆角', 10, 0)] },
        { title: '播放控制', fields: [toggle('autoplay', '自动播放', true), toggle('muted', '静音', true), toggle('loop', '循环播放', key === 'Video'), toggle('controls', '显示控制条'), toggle('autoReconnect', '自动重连', true), number('reconnectInterval', '重连间隔 (ms)', 3000, 500), number('reconnectMaxCount', '最大重连次数 (-1 不限)', key === 'FlvPlayer' ? -1 : 3, -1), number('connectTimeout', '连接超时 (ms)', 15000, 1000)] }
    ];
    if (key === 'Clock') return [{ title: '时钟外观', fields: [{ ...number('border', '边框宽度', 6, 0), step: .5 }, color('color', '指针颜色'), color('bgColor', '表盘颜色', '#84a5e9'), color('borderColor', '边框颜色')] }];
    if (key === 'CountDown') return [{ title: '倒计时', fields: [number('dataset', '持续时间 (s)', 600, 0), toggle('useEndDate', '使用截止时间'), field('endDate', '截止时间', 'datetime', Date.now()), select('style', '分隔样式', ['时分秒', '冒号']), toggle('showDay', '显示天数')] },
        { title: '翻牌外观', fields: [color('flipperBgColor', '卡片背景', '#16293e'), color('flipperTextColor', '文字颜色', '#4a9ef8'), number('flipperWidth', '卡片宽度', 30, 1), number('flipperHeight', '卡片高度', 50, 1), number('flipperRadius', '圆角', 5, 0), number('flipperGap', '间距', 10, 0), select('flipperType', '翻转方向', [['down', '向下'], ['up', '向上']], 'down'), number('flipperSpeed', '翻转时长 (ms)', 450, 0)] }];
    if (key === 'TimeCommon') return [{ title: '日期格式', fields: [select('dateFormat', '显示格式', [['year', '年'], ['yearMonth', '年月'], ['yearMonthDay', '年月日'], ['yearMonthDayWeek', '年月日 星期'], ['yearMonthDayTime', '年月日 时间'], ['yearMonthDayWeekTime', '年月日 星期 时间'], ['timeAboveDate', '时间和日期（两行）'], ['timeOnly', '仅时间'], ['weekTime', '星期 时间'], ['custom', '自定义']], 'yearMonthDayTime'), select('dateSeparator', '日期分隔符', [['-', '横线'], ['/', '斜线'], ['.', '点'], ['cn', '年月日']]), text('customFormat', '自定义格式', 'YYYY-MM-DD HH:mm:ss'), toggle('showSeconds', '显示秒', true), toggle('use24Hour', '24 小时制', true)] },
        { title: '字体', fields: [number('timeSize', '字号', 24, 1), number('timeLineHeight', '行高', 50, 1), number('timeTextIndent', '字间距', 2), color('timeColor', '文字颜色', '#e6f7ff'), select('fontWeight', '字体粗细', weights)] }, { title: '阴影', fields: shadow }];
    return [];
}
