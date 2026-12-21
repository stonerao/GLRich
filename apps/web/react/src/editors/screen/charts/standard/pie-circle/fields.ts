import { color, number, select, text } from '../../schema';

export const pieCirclePrecision = select('precision', '精度', [['0', '整数'], ['1', '1位小数'], ['2', '2位小数'], ['3', '3位小数'], ['4', '4位小数']], '2');
export const pieCirclePresetOptions = [{ value: '360', label: '完整圆' }, { value: '180', label: '半圆' }, { value: '270', label: '3/4圆' }];
export const pieCircleShapeFields = [select('style', '样式', [['solid', '普通'], ['segmented', '分段']], 'solid'),
    { ...number('segmentCount', '段数', 40, 1, 720), nullable: true, step: 1 },
    { ...number('segmentGap', '分段间隔(°)', 2, 0, 30), nullable: true, step: 0.5 },
    { ...number('startAngle', '起始角度', 90, 0, 360), nullable: true, step: 1 },
    { ...number('angleRange', '角度范围', 360, 1, 360), nullable: true, step: 1 }];
export const pieCircleCenterFields = [color('textStyle.color', '颜色', '#56B9F8'), { ...number('textStyle.fontSize', '字体大小', 30, 0), nullable: true, step: 1 }, text('left', '水平位置', 'center'), text('top', '垂直位置', 'middle')];
export const pieCircleProgressFields = [color('color', '颜色', '#03a9f4'), { ...number('shadowBlur', '阴影模糊', 10, 0, 50), nullable: true, step: 1 }, color('shadowColor', '阴影颜色', '#97e2f5')];
export const pieCircleTrackFields = [color('color', '颜色', '#00bcd44a'), { ...number('shadowBlur', '阴影模糊', 0, 0), nullable: true, step: 1 }, color('shadowColor', '阴影颜色', '#00bcd44a')];
export const pieCircleTrackWidth = select('radius.0', '轨道宽度', [['75%', '窄'], ['60%', '中'], ['45%', '宽'], ['30%', '更宽']], '75%');
