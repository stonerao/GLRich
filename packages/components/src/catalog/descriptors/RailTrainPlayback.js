export const defaultConfig = { modelUrl: '', routeUrl: '', autoStart: true };

/** @returns {import('../types.js').ComponentMetadata} */
export function createMetadata() {
    return {
        displayName: '铁路列车运行',
        description: '沿股道分节贴轨运行，支持进站减速、停车、出站和错峰往返。',
        category: 'animation',
        icon: 'icon-path',
        defaultConfig: { ...defaultConfig },
        configSchema: [
            { key: 'modelUrl', label: '列车模型', type: 'asset' },
            { key: 'routeUrl', label: '股道 JSON 地址', type: 'text' },
            { key: 'autoStart', label: '自动播放', type: 'boolean' }
        ],
        methods: [
            { name: 'play', title: '播放' },
            { name: 'pause', title: '暂停' },
            { name: 'stop', title: '复位' }
        ]
    };
}
