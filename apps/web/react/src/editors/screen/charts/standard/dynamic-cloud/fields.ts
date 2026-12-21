import type { DataRecord } from '@w3d/screen-core';
import { number, select, text, toggle } from '../../schema';

export function dynamicCloudFields(controls: DataRecord) {
    return [
        select('animationType', '动画类型', [['sphere', '球形旋转'], ['horizontal', '水平滚动'], ['vertical', '垂直滚动']], 'sphere'),
        { ...number('animationSpeed', '动画速度 (ms)', 500, 30, 900), step: 10 },
        { ...number('minFontSize', '最小字体大小', 12, 8, Number(controls.maxFontSize)), nullable: true },
        { ...number('maxFontSize', '最大字体大小', 40, Number(controls.minFontSize), 100), nullable: true },
        { ...number('displayCount', '显示个数', 20, 1, 100), nullable: true },
        toggle('showTooltip', '显示提示框'),
        select('fontWeight', '字体粗细', [['normal', '正常'], ['bold', '加粗'], ['300', '较细'], ['600', '较粗']], 'normal'),
        text('fontFamily', '字体家族', 'Microsoft YaHei')
    ];
}
