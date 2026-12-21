/**
 * 代码生成器工具函数
 */

/**
 * 缩进多行代码
 */
export function indentLines(code: string, indent: string): string {
    return code
        .split('\n')
        .map((line) => (line ? `${indent}${line}` : line))
        .join('\n');
}

/**
 * 速度映射到实际时长（秒）
 */
export function getAnimationDuration(speed: string, customDuration: number): number {
    const speedMap: Record<string, number> = {
        slow: 1.0,
        normal: 0.5,
        fast: 0.3,
        uniform: customDuration
    };
    return speedMap[speed] || customDuration;
}

/**
 * 转义字符串中的单引号
 */
export function escapeQuotes(str: string): string {
    return String(str).replace(/'/g, "\\'");
}

/**
 * 运算符符号转换为后端格式
 */
export function normalizeOperator(operator: string): string {
    const symbolToEnglish: Record<string, string> = {
        '=': 'EQ',
        '==': 'EQ',
        '===': 'EQ',
        '!=': 'NE',
        '!==': 'NE',
        '<>': 'NE',
        '>': 'GT',
        '<': 'LT',
        '>=': 'GTE',
        '<=': 'LTE',
        like: 'LIKE',
        LIKE: 'LIKE',
        in: 'IN',
        IN: 'IN',
        'not in': 'NOT_IN',
        'NOT IN': 'NOT_IN'
    };
    return symbolToEnglish[operator] || operator;
}

// ==================== 动画模板系统 ====================

/** 动画类型 */
export type AnimationType = 'fadeIn' | 'slideIn' | 'slideLeft' | 'slideRight' | 'scaleIn' | 'rotateIn' | 'bounceIn';

/** 动画样式配置 */
interface AnimationStyleConfig {
    /** 初始样式 */
    initial: Record<string, string>;
    /** 最终样式（显示时） */
    final: Record<string, string>;
    /** 隐藏时的样式（可选，默认使用 initial） */
    hideTarget?: Record<string, string>;
    /** 是否需要动态宽度（用于左右移动） */
    useDynamicWidth?: boolean;
    /** 移动方向：-1 左，1 右 */
    direction?: number;
}

/** 动画模板配置 */
export const ANIMATION_TEMPLATES: Record<AnimationType, AnimationStyleConfig> = {
    fadeIn: {
        initial: { opacity: '0' },
        final: { opacity: '1' }
    },
    slideIn: {
        initial: { opacity: '0', transform: 'translateX(100px)' },
        final: { opacity: '1', transform: 'translateX(0)' },
        hideTarget: { opacity: '0', transform: 'translateX(-100px)' }
    },
    // 左移动：显示从左侧进入，隐藏向左侧退出（使用组件宽度）
    slideLeft: {
        initial: { opacity: '0', transform: 'translateX(-100px)' },
        final: { opacity: '1', transform: 'translateX(0)' },
        hideTarget: { opacity: '0', transform: 'translateX(-100px)' },
        useDynamicWidth: true,
        direction: -1
    },
    // 右移动：显示从右侧进入，隐藏向右侧退出（使用组件宽度）
    slideRight: {
        initial: { opacity: '0', transform: 'translateX(100px)' },
        final: { opacity: '1', transform: 'translateX(0)' },
        hideTarget: { opacity: '0', transform: 'translateX(100px)' },
        useDynamicWidth: true,
        direction: 1
    },
    scaleIn: {
        initial: { opacity: '0', transform: 'scale(0.8)' },
        final: { opacity: '1', transform: 'scale(1)' }
    },
    rotateIn: {
        initial: { opacity: '0', transform: 'rotate(-180deg)' },
        final: { opacity: '1', transform: 'rotate(0deg)' },
        hideTarget: { opacity: '0', transform: 'rotate(180deg)' }
    },
    bounceIn: {
        initial: { opacity: '0', transform: 'scale(0.3)' },
        final: { opacity: '1', transform: 'scale(1)' }
    }
};

/**
 * 检查动画是否需要动态宽度
 */
export function needsDynamicWidth(animationType: AnimationType): boolean {
    return ANIMATION_TEMPLATES[animationType]?.useDynamicWidth === true;
}

/**
 * 获取动画移动方向
 */
export function getAnimationDirection(animationType: AnimationType): number {
    return ANIMATION_TEMPLATES[animationType]?.direction || 1;
}

/**
 * 生成设置样式的代码
 */
export function generateSetStylesCode(elemVar: string, styles: Record<string, string>, indent: string): string {
    return (
        Object.entries(styles)
            .map(([prop, value]) => `${indent}${elemVar}.style.setProperty('${prop}', '${value}', 'important')`)
            .join('\n') + '\n'
    );
}

/**
 * 生成清除样式的代码
 */
export function generateRemoveStylesCode(elemVar: string, properties: string[], indent: string): string {
    return properties.map((prop) => `${indent}${elemVar}.style.removeProperty('${prop}')`).join('\n') + '\n';
}

/**
 * 获取动画涉及的所有样式属性
 */
export function getAnimationProperties(animationType: AnimationType): string[] {
    const template = ANIMATION_TEMPLATES[animationType];
    const props = new Set<string>(['transition', 'display']);
    Object.keys(template.initial).forEach((p) => props.add(p));
    Object.keys(template.final).forEach((p) => props.add(p));
    if (template.hideTarget) {
        Object.keys(template.hideTarget).forEach((p) => props.add(p));
    }
    return Array.from(props);
}
