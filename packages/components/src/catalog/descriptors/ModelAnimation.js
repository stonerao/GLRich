export function createMetadata() {
    return {
        displayName: '模型动画',
        description: '播放模型自带的动画',
        icon: '🎬',
        category: 'animations',
        defaultConfig: {
            target: null,
            clipIndex: 0,
            loop: true,
            timeScale: 1.0
        },
        methods: [
            { name: 'playAnimation', title: '播放模型动画', description: '播放目标模型动画' },
            { name: 'stop', title: '停止动画', description: '停止当前模型动画播放' }
        ],
        configSchema: [
            {
                key: 'clipIndex',
                label: '动画索引',
                type: 'number',
                default: 0,
                min: 0,
                step: 1
            },
            {
                key: 'loop',
                label: '循环播放',
                type: 'boolean',
                default: true
            },
            {
                key: 'timeScale',
                label: '播放速度',
                type: 'number',
                default: 1.0,
                min: 0.1,
                max: 5,
                step: 0.1
            }
        ]
    };
}
