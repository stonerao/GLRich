/**
 * 动画类型常量定义
 */

/** 动画类型选项 */
export const ANIMATION_TYPE_OPTIONS = [
    { label: '渐显', value: 'fadeIn' },
    { label: '左移动', value: 'slideLeft' },
    { label: '右移动', value: 'slideRight' },
    { label: '缩放', value: 'scaleIn' },
    { label: '旋转', value: 'rotateIn' },
    { label: '弹跳', value: 'bounceIn' }
];

/** 动画速度选项 */
export const ANIMATION_SPEED_OPTIONS = [
    { label: '慢速', value: 'slow' },
    { label: '正常', value: 'normal' },
    { label: '快速', value: 'fast' },
    { label: '匀速', value: 'uniform' }
];

/** 显示效果选项 */
export const DISPLAY_EFFECT_OPTIONS = [
    { label: '正常显示', value: 'normal' },
    { label: '高亮显示', value: 'highlight' },
    { label: '闪烁显示', value: 'blink' },
    { label: '脉冲显示', value: 'pulse' }
];

/** 透明度标记 */
export const OPACITY_MARKS = {
    0: '0%',
    0.5: '50%',
    1: '100%'
};
