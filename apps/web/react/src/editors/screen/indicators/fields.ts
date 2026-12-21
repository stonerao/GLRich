import type { OptionField, OptionSection } from '../basics/fields';
import type { IndicatorKey } from './defaults';

const field = (
    path: string,
    label: string,
    kind: OptionField['kind'],
    extra: Partial<OptionField> = {}
): OptionField => ({ path, label, kind, ...extra });
const number = (path: string, label: string, min?: number, max?: number, unit?: string) =>
    field(path, label, 'number', { min, max, unit });
const color = (path: string, label: string) => field(path, label, 'color');
const toggle = (path: string, label: string) => field(path, label, 'boolean');
const text = (path: string, label: string) => field(path, label, 'text');
const select = (path: string, label: string, options: [string, string][]) =>
    field(path, label, 'select', { options: options.map(([value, label]) => ({ value, label })) });
const gradient = (prefix: string, label: string) => [
    color(prefix + 'Color', label),
    color(prefix + 'ColorEnd', '渐变终色'),
    number(prefix + 'ColorAngle', '渐变角度', undefined, undefined, '°')
];
export function indicatorSections(key: IndicatorKey): OptionSection[] {
    if (key === 'Number')
        return [
            {
                title: '数值',
                fields: [
                    number('numberSize', '字号', 1),
                    number('precision', '小数位数', 0, 100),
                    ...gradient('number', '数值颜色'),
                    toggle('numberBold', '加粗'),
                    toggle('numberItalic', '斜体'),
                    toggle('showSeparator', '千分位分隔'),
                    select('textAlign', '对齐', [
                        ['left', '左'],
                        ['center', '中'],
                        ['right', '右']
                    ])
                ]
            },
            ...(['prefix', 'suffix'] as const).map((side) => ({
                title: side === 'prefix' ? '前缀' : '后缀',
                fields: [
                    text(side + 'Text', '文字'),
                    ...gradient(side, '文字颜色'),
                    number(side + 'Size', '字号', 1),
                    number(side + 'Gap', '间距', 0),
                    toggle(side + 'Bold', '加粗'),
                    toggle(side + 'Italic', '斜体')
                ]
            })),
            {
                title: '数值动画',
                fields: [number('from', '初始值'), number('dur', '动画时长', 0, undefined, 's')]
            }
        ];
    if (key === 'FlipperNumber')
        return [
            {
                title: '翻牌',
                fields: [
                    number('flipperLength', '显示个数', 1),
                    number('flipperWidth', '单牌宽度', 1),
                    number('flipperHeight', '单牌高度', 1),
                    number('flipperRadius', '圆角', 0),
                    number('flipperGap', '间隔', 0),
                    number('flipperBorderWidth', '内边框', 0, 10),
                    color('flipperBgColor', '背景色'),
                    color('flipperTextColor', '字体色')
                ]
            },
            {
                title: '翻转',
                fields: [
                    select('flipperType', '方向', [
                        ['down', '下翻'],
                        ['up', '上翻']
                    ]),
                    number('flipperSpeed', '时长', 100, 900, 'ms')
                ]
            }
        ];
    if (key === 'Icon')
        return [
            {
                title: '图标',
                fields: [
                    text('dataset', '图标名称'),
                    color('color', '颜色'),
                    number('size', '尺寸', 0),
                    select('rotate', '快捷旋转', [
                        ['0', '0°'],
                        ['90', '90°'],
                        ['180', '180°'],
                        ['270', '270°']
                    ])
                ]
            }
        ];
    return [
        {
            title: '坐标轴',
            fields: [
                text('xAxisLabel', 'X 轴标签'),
                color('xAxisColor', 'X 轴颜色'),
                number('xAxisFontSize', 'X 轴字号', 10),
                number('xMax', 'X 轴量程', 1),
                text('yAxisLabel', 'Y 轴标签'),
                color('yAxisColor', 'Y 轴颜色'),
                number('yAxisFontSize', 'Y 轴字号', 10),
                number('yMax', 'Y 轴量程', 1),
                color('axisColor', '轴线颜色'),
                number('axisWidth', '轴线宽度', 1),
                toggle('showArrow', '坐标箭头')
            ]
        },
        {
            title: '进度环',
            fields: [
                toggle('ringShow', '显示进度环'),
                number('ringRadius', '半径', 50),
                number('ringWidth', '宽度', 4),
                number('ringProgress', '进度', 0, 100, '%'),
                color('ringColorStart', '渐变起色'),
                color('ringColorEnd', '渐变终色'),
                color('ringBgColor', '轨道颜色'),
                toggle('ringDotShow', '显示指示点'),
                number('ringDotSize', '指示点大小', 0),
                color('ringDotColor', '指示点颜色')
            ]
        },
        {
            title: '同心圆',
            fields: [
                toggle('circleShow', '显示参考圆'),
                number('circleCount', '数量', 0),
                color('circleColor', '颜色'),
                number('circleWidth', '线宽', 0)
            ]
        },
        {
            title: '数据点',
            fields: [
                number('dotSize', '大小', 0),
                color('dotColor', '颜色'),
                toggle('dotGlow', '光晕'),
                color('dotGlowColor', '光晕颜色'),
                number('dotGlowSize', '光晕范围', 0)
            ]
        }
    ];
}
export const ruleFields: OptionSection[] = [
    {
        title: '匹配',
        fields: [
            toggle('enabled', '启用规则'),
            select('operator', '比较方式', [
                ['gte', '大于等于'],
                ['gt', '大于'],
                ['lte', '小于等于'],
                ['lt', '小于'],
                ['eq', '等于'],
                ['neq', '不等于']
            ]),
            number('value', '比较值')
        ]
    },
    {
        title: '图标',
        fields: [
            toggle('iconEnabled', '显示图标'),
            select('iconType', '图标来源', [
                ['default', '默认'],
                ['iconify', 'Iconify'],
                ['upload', '图片资源']
            ]),
            select('defaultIcon', '默认形状', [
                ['up', '向上'],
                ['down', '向下']
            ]),
            text('iconifyName', '图标名称'),
            text('iconUrl', '图片地址'),
            number('iconSize', '大小', 0),
            color('iconColor', '颜色'),
            select('iconPosition', '位置', [
                ['prefix', '左'],
                ['suffix', '右'],
                ['top', '上'],
                ['bottom', '下']
            ]),
            number('iconGap', '间隔', 0),
            number('iconOffsetY', '垂直偏移')
        ]
    },
    {
        title: '文字覆盖',
        fields: [
            toggle('textColorEnabled', '覆盖文字颜色'),
            color('textColor', '颜色'),
            color('textColorEnd', '渐变终色')
        ]
    },
    {
        title: '背景',
        fields: [
            toggle('bgColorEnabled', '显示背景'),
            color('bgColor', '颜色'),
            color('bgColorEnd', '渐变终色'),
            number('bgColorAngle', '渐变角度', undefined, undefined, '°'),
            number('bgPadding', '内边距', 0),
            number('bgRadius', '圆角', 0)
        ]
    }
];
