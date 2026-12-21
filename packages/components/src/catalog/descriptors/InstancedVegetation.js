import { createDefaultConfig, methodDefinitions, eventDefinitions } from '../defaults/InstancedVegetation.js';
export function createMetadata() {
    return {
        displayName: '实例化植被', description: '完整近景树网格、远景树冠图集、分块 LOD 与地面遮蔽，保留稳定逐树身份和显隐配置', icon: '🌳', category: 'landscape',
        defaultConfig: createDefaultConfig(), methods: methodDefinitions, eventDefinitions,
        configSchema: [
            { key: 'enabled', label: '启用植被', type: 'boolean', default: true },
            { key: 'factoryModelRef', label: '厂区模型组件', type: 'string' },
            { key: 'treeUrl', label: '树模型资源', type: 'string' },
            { key: 'treeFormat', label: '树模型格式', type: 'select', options: [{ label: 'GLB', value: 'glb' }, { label: 'GLTF', value: 'gltf' }, { label: 'FBX', value: 'fbx' }] },
            { key: 'treeHeight', label: '基准树高', type: 'number', min: 0.1, default: 16 },
            { key: 'renderLayer', label: '渲染层', type: 'number', min: 0, max: 31, default: 0 },
            { key: 'interactive', label: '允许选择树木', type: 'boolean', default: true },
            { key: 'distribution', label: '分布模式', type: 'select', options: [{ label: '确定性生成', value: 'generated' }, { label: '固定逐树分布', value: 'instances' }] },
            ...['instances', 'hiddenIds', 'generation', 'lod', 'atlas', 'shadow', 'terrain'].map(key => ({ key, label: key, type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true }))
        ]
    };
}
