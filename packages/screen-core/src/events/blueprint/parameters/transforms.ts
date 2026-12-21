import type { ParameterTransformType, ParameterTransformStep, ParameterValueConfig } from './types.js';
export const stepTypeOptions: Array<{ label: string; value: ParameterTransformType }> = [
    { label: '取字段', value: 'pick' },
    { label: '数字格式化', value: 'numberFormat' },
    { label: '数学运算', value: 'math' },
    { label: '文本模板', value: 'template' },
    { label: '默认值', value: 'fallback' },
    { label: '表达式', value: 'expression' }
];

export const numberMethodOptions = [
    { label: '四舍五入', value: 'round' },
    { label: '向下取整', value: 'floor' },
    { label: '向上取整', value: 'ceil' }
];

export const mathOperatorOptions = [
    { label: '加', value: 'add' },
    { label: '减', value: 'subtract' },
    { label: '乘', value: 'multiply' },
    { label: '除', value: 'divide' }
];

export const pathTreeOptions = [
    {
        label: '当前值字段',
        value: '_group_current_value',
        disabled: true,
        children: [
            { label: '当前值 (value)', value: 'value', description: '直接使用当前转换值' },
            { label: 'X 坐标 (x)', value: 'x', description: '从当前值对象中读取 x' },
            { label: 'Y 坐标 (y)', value: 'y', description: '从当前值对象中读取 y' },
            { label: 'Z 坐标 (z)', value: 'z', description: '从当前值对象中读取 z' },
            { label: 'ID (id)', value: 'id', description: '从当前值对象中读取 id' },
            { label: '名称 (name)', value: 'name', description: '从当前值对象中读取 name' }
        ]
    },
    {
        label: '三维业务数据 data',
        value: '_group_w3d_data',
        disabled: true,
        children: [
            { label: '业务对象 (data)', value: 'data', description: '完整业务数据对象' },
            { label: '业务 ID (data.id)', value: 'data.id' },
            { label: '名称 (data.name)', value: 'data.name' },
            { label: '经度 (data.longitude)', value: 'data.longitude' },
            { label: '纬度 (data.latitude)', value: 'data.latitude' },
            { label: '车牌号 (data.plateNo)', value: 'data.plateNo' },
            { label: '驾驶员 (data.driverName)', value: 'data.driverName' },
            { label: '位置 X (data.position.x)', value: 'data.position.x' },
            { label: '位置 Y (data.position.y)', value: 'data.position.y' },
            { label: '位置 Z (data.position.z)', value: 'data.position.z' }
        ]
    },
    {
        label: '三维辅助信息 meta',
        value: '_group_w3d_meta',
        disabled: true,
        children: [
            { label: '目标名称 (meta.targetName)', value: 'meta.targetName' },
            { label: 'Mesh 名称 (meta.meshName)', value: 'meta.meshName' },
            { label: '节点路径 (meta.nodePath)', value: 'meta.nodePath' },
            { label: '对象 UUID (meta.objectUuid)', value: 'meta.objectUuid' },
            { label: '坐标对象 (meta.point)', value: 'meta.point' },
            { label: '坐标 X (meta.point.x)', value: 'meta.point.x' },
            { label: '坐标 Y (meta.point.y)', value: 'meta.point.y' },
            { label: '坐标 Z (meta.point.z)', value: 'meta.point.z' },
            { label: '经度 (meta.longitude)', value: 'meta.longitude' },
            { label: '纬度 (meta.latitude)', value: 'meta.latitude' }
        ]
    },
    {
        label: '完整事件',
        value: '_group_event_root',
        disabled: true,
        children: [
            { label: '事件对象 (event)', value: 'event' },
            { label: '三维组件 ID (event.componentId)', value: 'event.componentId' },
            { label: '三维组件类型 (event.componentType)', value: 'event.componentType' },
            { label: '三维组件名称 (event.componentName)', value: 'event.componentName' }
        ]
    }
];

export function createStepId() {
    return `transform_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultStep(type: ParameterTransformType): ParameterTransformStep {
    if (type === 'pick') return { id: createStepId(), type, path: 'value' };
    if (type === 'numberFormat') return { id: createStepId(), type, method: 'round', precision: 2 };
    if (type === 'math') return { id: createStepId(), type, operator: 'multiply', operand: 1 };
    if (type === 'template') return { id: createStepId(), type, template: '{{value}}' };
    if (type === 'fallback') return { id: createStepId(), type, value: '--' };
    return { id: createStepId(), type, expression: 'value' };
}

export function normalizeStep(step: any): ParameterTransformStep {
    const type = stepTypeOptions.some((item) => item.value === step?.type)
        ? (step.type as ParameterTransformType)
        : 'pick';
    return {
        ...createDefaultStep(type),
        ...step,
        type,
        id: step?.id || createStepId()
    };
}

export function cloneSteps(steps: any): ParameterTransformStep[] {
    return Array.isArray(steps) ? steps.map(normalizeStep) : [];
}

export function formatSourceLabel(config: ParameterValueConfig) {
    const sourceTypeMap: Record<string, string> = {
        static: '静态值',
        event: '事件参数',
        component: '组件属性',
        pageParam: '页面参数',
        variable: '变量',
        expression: '表达式'
    };
    return `${sourceTypeMap[config.sourceType] || '来源'} ${config.sourceValue || '(完整对象)'}`;
}

export function formatStepSummary(step: ParameterTransformStep) {
    if (step.type === 'pick') return `取字段 ${step.path || 'value'}`;
    if (step.type === 'numberFormat') return `数字格式化 ${step.method || 'round'} ${step.precision ?? 0} 位`;
    if (step.type === 'math') return `数学运算 ${step.operator || 'multiply'} ${step.operand ?? 0}`;
    if (step.type === 'template') return '文本模板';
    if (step.type === 'fallback') return `默认值 ${String(step.value ?? '')}`;
    if (step.type === 'expression') return '表达式';
    return '转换';
}
