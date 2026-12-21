import type { ParameterTransformStep } from '../parameters/types.js';
import type { ActionType } from '../constants/actions.js';
import type { BlueprintSimpleCondition } from '../types.js';

/**
 * 代码生成器类型定义
 */

/** 动画配置 */
export interface AnimationConfig {
    enabled: boolean;
    type: 'fadeIn' | 'slideIn' | 'scaleIn' | 'rotateIn' | 'bounceIn';
    speed: 'slow' | 'normal' | 'fast' | 'uniform';
    duration: number;
    delay: number;
}

/** 显示/隐藏动作配置 */
export interface DisplayActionConfig {
    animation?: AnimationConfig;
    effect?: string;
    opacity?: number;
}

/** 导航动作配置 */
export interface NavigationActionConfig {
    linkType?: 'internal' | 'external';
    pageId?: string;
    /** 页面唯一标识（复制工程时保持不变，优先使用） */
    pageUid?: string;
    externalUrl?: string;
    url?: string;
    target?: string;
    urlSourceType?: 'static' | 'event' | 'component' | 'pageParam' | 'variable' | 'expression';
    urlSourceValue?: string;
    openMode?: 'self' | 'newTab' | 'newWindow' | 'parent' | 'top';
    params?: NavigationParameter[];
    delay?: number;
    delayUnit?: 's' | 'ms';
    showConfirm?: boolean;
    confirmMessage?: string;
}

export interface NavigationParameter {
    key: string;
    value?: string | number | boolean | null;
    sourceType?: string;
    sourceValue?: string;
}

/** 数据刷新动作配置 */
export interface DataActionConfig {
    targetParamType: 'filters' | 'parameters' | 'dynamicParams';
    paramMappings: ParamMapping[];
    showLoading?: boolean;
    errorHandling?: 'console' | 'alert' | 'ignore';
}

/** 设置值动作配置 */
export interface SetValueActionConfig {
    sourceType: 'static' | 'event' | 'component' | 'pageParam' | 'variable' | 'expression';
    sourceValue: string;
    sourceMode?: 'upstreamOutput' | 'custom';
    transforms?: ParameterTransformStep[];
    targetType?: 'componentValue' | 'w3dVariable' | 'sharedVariable';
    targetVariableName?: string;
    targetVariableMode?: 'value' | 'show' | 'hide' | 'toggle';
    validateVariableType?: boolean;
    eventFieldType?: string;
}

/** 页面 layer 动作配置 */
export interface PageLayerActionConfig {
    sourceType: 'static' | 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'customCode';
    sourceValue: string;
    code?: string;
}

/** 三维组件事件动作配置 */
export interface ComponentEventActionConfig {
    /** 三维场景内部组件ID */
    sceneComponentId: string;
    /** 三维场景内部组件类型 */
    sceneComponentType?: string;
    /** 需要调用的方法 */
    method: string;
    /** 方法参数 */
    args?: any[];
}

/** 延迟执行动作配置 */
export interface DelayActionConfig {
    /** 延迟时间，单位：秒 */
    duration: number;
}

/** 参数映射 */
export interface ParamMapping {
    paramKey: string;
    operator?: string;
    sourceType: 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static';
    sourceValue: string;
    transforms?: ParameterTransformStep[];
    clearValues?: string[];
}

/** 代码生成上下文 */
export interface CodeGeneratorContext {
    /** 缩进字符串 */
    indent: string;
    /** 变量后缀（避免重名） */
    varSuffix: string;
    /** 事件索引 */
    eventIndex: number;
    /** 事件变量名 */
    eventVarName?: string;
    /** 当前分支是否已经把 W3D 事件输出映射到 event.value */
    w3dBranchHasEventOutput?: boolean;
    /** store 变量名 */
    storeVarName?: string;
}

/** 自定义代码动作配置 */
export interface CustomCodeActionConfig {
    /** 自定义代码内容 */
    code: string;
    /** 是否异步执行 */
    async?: boolean;
}

/** 动作配置 */
export interface ActionConfig {
    id: string;
    name: string;
    type: ActionType;
}

/** 事件配置 */
export interface EventConfig {
    id: string;
    trigger: string;
    action: ActionConfig | null;
    actionConfig: Record<string, any>;
    targetComponents: string[];
    conditionType: 'none' | 'simple' | 'custom';
    customCondition?: string;
    simpleConditions?: SimpleCondition[];
}

/** 简单条件 */
export type SimpleCondition = BlueprintSimpleCondition;
