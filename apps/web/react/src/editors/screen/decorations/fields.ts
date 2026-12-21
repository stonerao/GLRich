import type { DataRecord } from '@w3d/screen-core';
import type { OptionField, OptionSection } from '../basics/fields';

const field = (
    path: string,
    label: string,
    kind: OptionField['kind'],
    extra: Partial<OptionField> = {}
): OptionField => ({ path, label, kind, ...extra });
const number = (path: string, label: string, min = 0, step = 1) =>
    field(path, label, 'number', { min, step });
const color = (path: string, label: string) => field(path, label, 'color');
const colors = [color('colors.0', '主色'), color('colors.1', '副色')];
const titles = [
    field('dataset', '标题文字', 'text'),
    color('textColor', '文字颜色'),
    number('textSize', '字号', 12)
];
export const borderChoices = [
    '科技边框 01',
    '科技边框 02',
    '发光边框 03',
    '标题边框 04',
    '内阴影边框 05',
    '简约边框 06',
    '渐变边框 07',
    '流光边框 08',
    '圆点边框 09',
    '科技边框 10',
    '多层边框 11',
    '斜角边框 12',
    '简洁边框 13'
].map((label, index) => ({ label, value: 'border' + String(index + 1).padStart(2, '0') }));
export function decorSections(key: string, option: DataRecord): OptionSection[] {
    if (key === 'BorderCommon')
        return [
            {
                title: '边框',
                fields: [
                    field('borderType', '边框类型', 'select'),
                    ...colors,
                    color('backgroundColor', '背景颜色')
                ]
            },
            ...(option.borderType === 'border04'
                ? [
                      {
                          title: '标题',
                          fields: [
                              field('borderTitle', '标题文字', 'text'),
                              number('borderTitleWidth', '标题宽度', 100),
                              number('borderTitleHeight', '标题基线', 20),
                              number('borderTitleSize', '字号', 12),
                              color('borderTitleColor', '文字颜色')
                          ]
                      }
                  ]
                : []),
            ...(['border01', 'border08'].includes(String(option.borderType))
                ? [
                      {
                          title: '动画',
                          fields: [
                              number('dur', '周期', 0.1, 0.1),
                              ...(option.borderType === 'border08'
                                  ? [field('reverse', '反向', 'boolean')]
                                  : [])
                          ]
                      }
                  ]
                : [])
        ];
    if (key === 'Decorates01')
        return [
            {
                title: '线条',
                fields: [
                    ...colors,
                    number('lineHeight', '线条高度'),
                    number('endWidth', '光点宽度'),
                    number('dur', '周期', 0.5, 0.1)
                ]
            }
        ];
    if (key === 'Decorates02') return [{ title: '虚线', fields: colors }];
    if (key === 'Decorates03' || key === 'Decorates06')
        return [
            { title: '标题', fields: titles },
            { title: '装饰颜色', fields: colors }
        ];
    if (key === 'Decorates04')
        return [{ title: '折线', fields: [field('reverse', '翻转', 'boolean'), ...colors] }];
    if (key === 'Decorates05')
        return [{ title: '接力线', fields: [...colors, number('dur', '分段周期', 2, 0.1)] }];
    if (key === 'CirclePoint')
        return [
            {
                title: '圆点',
                fields: [
                    number('outCircle', '外圆半径'),
                    number('inCircle', '内圆半径'),
                    number('outCircleWidth', '外圈粗细'),
                    color('outCircleColor', '外圈颜色'),
                    color('inCircleColor', '圆点颜色')
                ]
            }
        ];
    if (key === 'PipelineH' || key === 'PipelineV')
        return [
            {
                title: '管道',
                fields: [
                    field('color_type', '预设颜色', 'select', {
                        options: [
                            { value: '1', label: '蓝' },
                            { value: '2', label: '黄' }
                        ]
                    }),
                    color('o_color', '管道颜色'),
                    color('i_color', '水流颜色'),
                    field('line_class', '流向', 'select', {
                        options: [
                            { value: 'svg_ani_flow', label: '正向' },
                            { value: 'svg_ani_flow_back', label: '反向' },
                            { value: 'svg_ani_flow_stop', label: '停止' }
                        ]
                    })
                ]
            }
        ];
    if (key === 'FlowChartLine')
        return [
            {
                title: '流程连线',
                fields: [
                    number('lineNum', '向下分支'),
                    number('lineNumUp', '向上分支'),
                    number('lineWidth', '线条粗细', 1),
                    color('backgroundCol', '背景条颜色'),
                    color('animateCol', '流动颜色')
                ]
            }
        ];
    if (key === 'FullScreen')
        return [
            {
                title: '全屏按钮',
                fields: [
                    color('bgColor', '填充颜色'),
                    color('borderColor', '边框颜色'),
                    number('border', '边框粗细', 0, 0.5)
                ]
            }
        ];
    return [];
}
export function applyDecorField(option: DataRecord, path: string, value: unknown) {
    if (path !== 'color_type') return value;
    const preset = Number(value);
    option.color_type = preset;
    if (preset === 1) {
        option.o_color = '#0a7ae2';
        option.i_color = '#119bfa';
    }
    if (preset === 2) {
        option.o_color = '#ff9d00';
        option.i_color = '#f7ea37';
    }
    return preset;
}
