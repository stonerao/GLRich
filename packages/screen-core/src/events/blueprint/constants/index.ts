/**
 * 事件中心常量定义
 * 统一导出所有常量模块
 */

// 动作类型
export { type ActionType, type ActionDefinition, ACTION_OPTIONS, getDefaultActionConfig } from './actions.js';

// 条件类型
export { CONDITION_TYPE_OPTIONS, CONDITION_OPERATOR_OPTIONS, FILTER_OPERATOR_OPTIONS } from './conditions.js';

// 动画类型
export {
    ANIMATION_TYPE_OPTIONS,
    ANIMATION_SPEED_OPTIONS,
    DISPLAY_EFFECT_OPTIONS,
    OPACITY_MARKS
} from './animations.js';

// 导航类型
export { OPEN_MODE_OPTIONS, PAGE_LEVEL_TARGET, navigationActionValues, SUBROUTE_PARAMETER_PREFIX, isRouteParameterName, isSystemRouteParameter } from './navigation.js';
