import { createIFCDefaultConfig } from '../defaults/IFCLoader.js';

export function createMetadata() {
    return {
        displayName: 'IFC 模型加载器',
        description: '加载 IFC/BIM 模型并查询构件属性。SDK 能力描述不代表编辑器已注册或允许添加。',
        icon: '🏗️',
        category: 'loaders',
        defaultConfig: createIFCDefaultConfig(),
        methods: [
            { name: 'getModelInfo', title: '读取模型信息', params: [] },
            { name: 'getProperties', title: '查询 IFC 构件属性', params: [
                { name: 'expressID', type: 'number', required: true }
            ] }
        ],
        eventDefinitions: [
            { name: 'loadStart', description: '开始加载 IFC' },
            { name: 'loadProgress', description: '加载进度' },
            { name: 'loadComplete', description: '模型加载完成' },
            { name: 'error', description: '模型加载失败' }
        ]
    };
}
