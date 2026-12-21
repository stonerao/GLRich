export const defaultConfig = {
    actorModelName: '演练人物模型', stationModelName: '高铁站建筑',
    bakedLighting: true, reflectionStrength: 1, ambientOcclusion: true,
    renderQuality: 'performance',
};

/** @returns {import('../types.js').ComponentMetadata} */
export function createMetadata() {
    return {
        displayName: '消防演练',
        description: '车站 F2 的火情处置、疏散、警戒和设备联动模拟。',
        category: 'animation',
        icon: 'icon-path',
        defaultConfig: { ...defaultConfig },
        configSchema: [
            { key: 'actorModelName', label: '人物模型组件名称', type: 'text' },
            { key: 'bakedLighting', label: '日间烘焙光照', type: 'boolean' },
            { key: 'reflectionStrength', label: '地面反射强度', type: 'number', min: 0, max: 2, step: 0.05 },
            { key: 'ambientOcclusion', label: '环境光遮蔽（AO）', type: 'boolean' },
            { key: 'renderQuality', label: '渲染质量', type: 'select', default: 'performance',
                description: '全局抗锯齿开启时，均衡和高清分别请求 2× 和 4× 多重采样。', options: [
                    { value: 'performance', label: '性能' },
                    { value: 'balanced', label: '均衡' },
                    { value: 'high', label: '高清' },
                ] },
        ],
        methods: [
            { name: 'start', title: '开始演练' },
            { name: 'pause', title: '暂停演练' },
            { name: 'resume', title: '继续演练' },
            { name: 'stop', title: '结束演练' },
        ],
    };
}
