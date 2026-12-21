/**
 * 条件类型常量定义
 */

/** 条件类型选项 */
export const CONDITION_TYPE_OPTIONS = [
    { label: '无条件', value: 'none' },
    { label: '简单条件', value: 'simple' },
    { label: '自定义', value: 'custom' }
];

/** 条件运算符选项（用于简单条件） */
export const CONDITION_OPERATOR_OPTIONS = [
    { label: '=', value: '===' },
    { label: '≠', value: '!==' },
    { label: '含', value: 'includes' },
    { label: '>', value: '>' },
    { label: '<', value: '<' },
    { label: '≥', value: '>=' },
    { label: '≤', value: '<=' }
];

/** 过滤运算符选项（用于数据刷新的过滤条件） */
export const FILTER_OPERATOR_OPTIONS = [
    { label: '等于', value: 'EQ' },
    { label: '不等于', value: 'NE' },
    { label: '大于', value: 'GT' },
    { label: '小于', value: 'LT' },
    { label: '大于等于', value: 'GTE' },
    { label: '小于等于', value: 'LTE' },
    { label: '包含', value: 'IN' },
    { label: '不包含', value: 'NOT_IN' },
    { label: '模糊匹配', value: 'LIKE' },
    { label: '模糊不匹配', value: 'NOT_LIKE' },
    { label: '为空', value: 'IS_NULL' },
    { label: '不为空', value: 'IS_NOT_NULL' },
    { label: '区间', value: 'BETWEEN' }
];
