/**
 * 事件系统 - 参数值配置相关类型定义
 */

/** 参数值来源类型 */
export type ParameterSourceType = 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static';

/** 参数转换步骤类型 */
export type ParameterTransformType = 'pick' | 'numberFormat' | 'math' | 'template' | 'fallback' | 'expression';

/** 参数转换步骤（仅保存可序列化 JSON） */
export interface ParameterTransformStep {
    /** 步骤 ID，用于前端排序和编辑 */
    id?: string;
    /** 转换类型 */
    type: ParameterTransformType;
    /** 取字段路径 */
    path?: string;
    /** 数字格式化精度 */
    precision?: number;
    /** 数字格式化方式 */
    method?: 'round' | 'floor' | 'ceil';
    /** 数学运算符 */
    operator?: 'add' | 'subtract' | 'multiply' | 'divide';
    /** 数学运算数 */
    operand?: number;
    /** 文本模板，支持 {{value}}、{{event.data.name}} */
    template?: string;
    /** 兜底默认值 */
    value?: any;
    /** 高级表达式 */
    expression?: string;
}

/** 参数值配置（统一的数据结构） */
export interface ParameterValueConfig {
    /** 来源类型 */
    sourceType: ParameterSourceType;
    /** 来源值（具体的参数路径或静态值） */
    sourceValue: string;
    /** 可选转换步骤，在来源值解析后按顺序执行 */
    transforms?: ParameterTransformStep[];
}

/** 事件参数定义 */
export interface EventParamDefinition {
    /** 显示标签 */
    label: string;
    /** 参数值路径 */
    value: string;
    /** 值类型 */
    valueType?: 'string' | 'number' | 'boolean' | 'object' | 'any';
    /** 所属分组（用于选择器分组显示） */
    group?: string;
    /** 描述信息 */
    description?: string;
}

/** 组件属性路径定义 */
export interface ComponentPropertyPath {
    /** 组件ID */
    componentId: string;
    /** 属性路径（不包含组件ID） */
    propertyPath: string;
    /** 完整路径 */
    fullPath: string;
}

/** 组件属性定义 */
export interface ComponentPropertyDefinition {
    /** 显示标签 */
    label: string;
    /** 属性路径（包含组件ID） */
    value: string;
    /** 值类型 */
    valueType?: 'string' | 'number' | 'boolean' | 'object' | 'any';
    /** 所属分组（用于选择器分组显示） */
    group?: string;
    /** 组件ID */
    componentId?: string;
    /** 组件名称 */
    componentTitle?: string;
}

/** 组件类型枚举 */
export enum ComponentType {
    /** 文本组件 */
    TEXT = 'text',
    /** 按钮组件 */
    BUTTON = 'button',
    /** 输入框组件 */
    INPUT = 'input',
    /** 选择器组件 */
    SELECT = 'select',
    /** 单选/复选组组件 */
    RADIO_GROUP = 'radio_group',
    /** 时间选择器组件 */
    DATE_PICKER = 'date_picker',
    /** 图片组件 */
    IMAGE = 'image',
    /** 柱状图 */
    CHART_BAR = 'chart_bar',
    /** 折线图 */
    CHART_LINE = 'chart_line',
    /** 饼图 */
    CHART_PIE = 'chart_pie',
    /** 三维编辑器 */
    W3D_EDITOR = 'w3d_editor',
    /** 未知类型 */
    UNKNOWN = 'unknown'
}

/** 组件信息 */
export interface ComponentInfo {
    /** 组件ID */
    id: string;
    /** 图表key */
    chartKey: string;
    /** 图表框架 */
    chartFrame: string;
    /** 组件标题 */
    title: string;
    /** 组件类型 */
    type: ComponentType;
    /** 完整的组件对象 */
    component: any;
}

/** 属性定义 */
export interface PropertyDefinition {
    /** 属性标签 */
    label: string;
    /** 属性路径（相对于组件） */
    path: string;
    /** 值类型 */
    valueType: 'string' | 'number' | 'boolean' | 'object' | 'any';
    /** 是否可写 */
    writable?: boolean;
    /** 描述 */
    description?: string;
}

/** 组件类型识别配置 */
export interface ComponentTypePattern {
    /** 组件类型 */
    type: ComponentType;
    /** 匹配模式列表 */
    patterns: string[];
    /** 优先级（数字越大越优先匹配） */
    priority: number;
}

/** 参数选项配置 */
export interface ParameterOptionsConfig {
    /** 当前触发器类型 */
    currentTrigger?: string;
    /** 目标组件ID列表 */
    targetComponents?: string[];
    /** 排除的组件ID列表 */
    excludeComponents?: string[];
    /** 是否包含数据模型组件的字段 */
    includeDataModelFields?: boolean;
    /** 事件参数上下文 */
    eventParamContext?: {
        targetData?: any;
        interactActions?: any[];
    };
}

/** 代码生成上下文 */
export interface CodeGenerationContext {
    /** 生成的变量名 */
    varName: string;
    /** 缩进字符串 */
    indent: string;
    /** 事件对象变量名 */
    eventVarName?: string;
    /** Store 变量名 */
    storeVarName?: string;
    /** 索引后缀（用于循环中） */
    indexSuffix?: string;
}
