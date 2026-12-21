export function createMetadata() {
    return {
        displayName: '飞行相机',
        description: '自由飞行控制，相机激活后会自动关闭 Orbit 与其他相机模式',
        icon: '🛩️',
        category: 'controls',
        defaultConfig: {
            enabled: true,
            moveSpeed: 12,
            rollSpeed: 1.0,
            dragToLook: true,
            autoForward: false
        },
        configSchema: [
            { key: 'enabled', label: '启用', type: 'boolean', default: true },
            { key: 'moveSpeed', label: '移动速度', type: 'number', default: 12, min: 0.1, max: 200, step: 0.1 },
            { key: 'rollSpeed', label: '转向速度', type: 'number', default: 1, min: 0.1, max: 10, step: 0.1 },
            { key: 'dragToLook', label: '按住拖拽转向', type: 'boolean', default: true },
            { key: 'autoForward', label: '自动前进', type: 'boolean', default: false }
        ],
        methods: [
            { name: 'setEnabled', title: '启用开关', description: '启用或禁用飞行控制' },
            { name: 'activate', title: '激活控制', description: '激活飞行控制模式' },
            { name: 'deactivate', title: '退出控制', description: '退出飞行控制模式' }
        ],
        events: ['activate', 'deactivate', 'setEnabled']
    };
}
