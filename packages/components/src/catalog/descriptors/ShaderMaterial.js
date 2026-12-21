export const createDefaultConfig = () => ({
    // 默认配置为空，材质通过方法动态创建
});

export function createMetadata() {
    return {
        displayName: '着色器材质管理',
        description: '管理自定义 GLSL 或预设材质，不自动创建网格；createMaterial 同名会释放并覆盖旧材质。getMaterial 传入 params 时可能创建预设或更新已有 uniform，不是纯查询。',
        icon: '🎨', category: 'materials', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'createMaterial', params: [{ name: 'name', type: 'string', required: true }, { name: 'config', type: 'object' }] },
            { name: 'getMaterial', params: [{ name: 'name', type: 'string', required: true }, { name: 'params', type: 'object' }] },
            { name: 'removeMaterial', params: [{ name: 'name', type: 'string', required: true }] },
            { name: 'getAllMaterials', params: [] },
            { name: 'updateUniform', params: [{ name: 'name', type: 'string', required: true }, { name: 'uniformName', type: 'string', required: true }, { name: 'value', type: 'any', required: true }] },
            { name: 'getAvailablePresets', params: [] },
            { name: 'getPresetDefaults', params: [{ name: 'presetName', type: 'string', required: true }] }
        ],
        eventDefinitions: [
            { name: 'mounted' }, { name: 'materialCreated' }, { name: 'materialRemoved' }, { name: 'uniformUpdated' }
        ]
    };
}

