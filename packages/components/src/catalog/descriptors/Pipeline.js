export const createDefaultConfig = () => ({
    pipelines: [], // 管道数据数组
    globalConfig: {
        // 全局默认配置
        radius: 0.5, // 管道半径
        color: '#00ff00', // 管道颜色
        opacity: 0.8, // 透明度
        segments: 64, // 管道分段数（影响平滑度）
        radialSegments: 8, // 径向分段数
        materialType: 'standard', // 材质类型: 'basic', 'standard', 'phong'
        progress: 100, // 显示进度 (0-100)
        flow: {
            enabled: false, // 是否启用流光效果
            speed: 1.0, // 流光速度
            color: '#ffffff', // 流光颜色
            width: 0.2, // 流光宽度 (0-1)
            intensity: 1.5 // 流光强度
        }
    }
});

export function createMetadata() {
    return {
        displayName: '路径管线',
        description: '通过至少两个 {x,y,z} 路径点生成 CatmullRom 管线，支持绘制进度及流光材质。运行时管理映射不自动回写初始 pipelines 数组，持久化可读取 getAllPipelines。updateFlow 调整已有流光材质参数，不切换材质类型；切换请使用 updatePipeline。',
        icon: '〰️', category: 'effects', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'addPipeline', params: [{ name: 'pipelineData', type: 'object', required: true }] },
            { name: 'removePipeline', params: [{ name: 'id', type: 'string', required: true }] },
            { name: 'updateProgress', params: [{ name: 'id', type: 'string', required: true }, { name: 'progress', type: 'number', required: true, description: '0—100，运行时会限制范围' }] },
            { name: 'updateFlow', params: [{ name: 'id', type: 'string', required: true }, { name: 'flowConfig', type: 'object', required: true }] },
            { name: 'updatePipeline', description: '移除旧管线并按合并配置重建，会释放旧资源', params: [{ name: 'id', type: 'string', required: true }, { name: 'updates', type: 'object', required: true }] },
            { name: 'getPipeline', description: '返回内部配置对象引用', params: [{ name: 'id', type: 'string', required: true }] },
            { name: 'getAllPipelines', description: '返回包含内部配置对象的数组', params: [] },
            { name: 'clearPipelines', params: [] }
        ],
        eventDefinitions: [
            { name: 'pipelineAdded' }, { name: 'pipelineRemoved' }, { name: 'progressUpdated' },
            { name: 'flowUpdated' }, { name: 'pipelinesCleared' }
        ]
    };
}

