import { createDefaultConfig, methodDefinitions, eventDefinitions } from '../defaults/ProductionFlow.js';

export function createMetadata() {
    return {
        displayName: '生产工艺演示', description: '按共享业务时间展示工艺章节、支路、实例物料、加工与包装发运，支持物料拾取和跟随',
        icon: '🏭', category: 'production', defaultConfig: createDefaultConfig(), methods: methodDefinitions, eventDefinitions,
        configSchema: [
            { key: 'enabled', label: '启用组件', type: 'boolean', default: true },
            { key: 'autoEnter', label: '就绪后进入演示', type: 'boolean', default: false },
            { key: 'factoryModelRef', label: '厂区模型组件', type: 'string', description: '引用已加载模型组件的名称或 ID' },
            { key: 'vehicleModelRef', label: '发运车辆模型组件', type: 'string', description: '含真实货车节点的模型组件' },
            { key: 'viewMode', label: '初始演示模式', type: 'select', options: [{ label: '运输总览', value: 'overview' }, { label: '工序讲解', value: 'story' }] },
            { key: 'respectReducedMotion', label: '遵循减少动态效果设置', type: 'boolean', default: true },
            { key: 'loopOverview', label: '循环运输总览', type: 'boolean', default: true },
            { key: 'fontFamily', label: '标签字体', type: 'string', default: 'Microsoft YaHei' },
            { key: 'renderLayer', label: '渲染层', type: 'number', min: 0, max: 31, step: 1, default: 0 },
            { key: 'nodeBindings', label: '工艺节点绑定', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true },
            { key: 'branches', label: '支路显示', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true },
            { key: 'display', label: '显示选项', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true },
            { key: 'camera', label: '讲解镜头', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true },
            { key: 'dispatch', label: '包装与发运', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true }
        ]
    };
}
