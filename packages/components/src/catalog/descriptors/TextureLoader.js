// Three.RepeatWrapping 的协议数值；纯目录不导入渲染模块。
export const createDefaultConfig = () => ({
    url: '', wrapS: /** @type {1000} */ (1000), wrapT: /** @type {1000} */ (1000),
    repeat: [1, 1], offset: [0, 0], rotation: 0, flipY: true
});

export function createMetadata() {
    return {
        displayName: '贴图加载器',
        description: '加载贴图资源；更新配置后可调用 applyConfig 应用平铺、偏移和翻转。纹理需由调用方用于材质，不会自动创建场景网格。',
        icon: '🖼️', category: 'loaders', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'getTexture', title: '取得已加载贴图', params: [] },
            { name: 'applyConfig', title: '应用贴图配置', params: [] }
        ],
        eventDefinitions: [
            { name: 'loadStart', description: '开始加载' },
            { name: 'loadProgress', description: '加载进度' },
            { name: 'loadComplete', description: '加载成功，携带纹理对象' },
            { name: 'loadError', description: '加载失败' }
        ]
    };
}
