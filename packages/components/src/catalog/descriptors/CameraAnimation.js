export const createDefaultConfig = () => ({
    targetPosition: null,
    targetLookAt: null,
    duration: 1000,
    easing: 'easeInOutQuad',
    autoStart: false
});

export function createMetadata() {
    return {
        displayName: '相机位置动画',
        description: '将相机位置补间到 targetPosition。targetLookAt 是保留字段，当前实现不改变朝向；未提供目标位置时 play 不执行动画。',
        icon: '🎥',
        category: 'animations',
        defaultConfig: createDefaultConfig(),
        configSchema: [
            { key: 'targetPosition', type: 'array', label: '目标位置', description: '三轴坐标 [x, y, z]，null 表示无目标' },
            { key: 'duration', type: 'number', label: '时长', description: '单位：毫秒' },
            { key: 'easing', type: 'string', label: '缓动方式' },
            { key: 'autoStart', type: 'boolean', label: '挂载后自动播放' }
        ],
        methods: [{ name: 'play', title: '播放位置动画', params: [] }],
        eventDefinitions: [
            { name: 'update', description: '位置补间更新，不携带自定义数据' },
            { name: 'complete', description: '位置补间完成，不携带自定义数据' }
        ]
    };
}
