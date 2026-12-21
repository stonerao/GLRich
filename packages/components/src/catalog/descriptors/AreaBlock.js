export function createMetadata() {
    return {
        displayName: '区域块',
        description: '在三维空间中展示区域块，支持墙壁、底部和边框渲染，带云雾 Shader 效果',
        icon: '🏢',
        category: 'markers',
        defaultConfig: {
            areas: [
                {
                    id: 'area_default',
                    points: [
                        [-5, 0, -5],
                        [5, 0, -5],
                        [5, 0, 5],
                        [-5, 0, 5]
                    ]
                }
            ],
            globalConfig: {
                color: '#00ff00',
                showWall: true,
                showBottom: true,
                showBorder: true,
                wallHeight: 5,
                wallOpacity: 0.5,
                bottomOpacity: 0.5,
                borderWidth: 2,
                borderGlow: true,
                animationSpeed: 1.0,
                opacity: 0.5
            }
        },
        methods: [
            {
                name: 'addArea',
                title: '添加区域',
                description: '新增一个区域块',
                params: [
                    { name: 'areaData', title: '区域数据', type: 'object', required: true }
                ]
            },
            {
                name: 'removeArea',
                title: '删除区域',
                description: '按区域ID删除区域块',
                params: [
                    { name: 'id', title: '区域ID', type: 'string', required: true }
                ]
            },
            { name: 'getAllAreas', title: '获取全部区域', description: '返回全部区域块数据' },
            { name: 'clearAreas', title: '清空区域', description: '删除全部区域块' },
            {
                name: 'updateData',
                title: '更新区域数据',
                description: '批量更新区域块数据',
                params: [
                    { name: 'data', title: '区域数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        configSchema: [
            {
                key: 'areas',
                label: '区域块列表',
                type: 'json',
                default: [],
                description: '通过弹窗统一管理区域块与点位，点击保存后整体更新区域块。'
            },
            {
                key: 'globalConfig.color',
                label: '主颜色',
                type: 'color',
                default: '#00ff00',
                group: '外观'
            },
            {
                key: 'globalConfig.wallHeight',
                label: '墙壁高度',
                type: 'number',
                default: 5,
                min: 0,
                max: 100,
                step: 1,
                group: '墙壁'
            },
            {
                key: 'globalConfig.showWall',
                label: '显示墙壁',
                type: 'boolean',
                default: true,
                group: '墙壁'
            },
            {
                key: 'globalConfig.wallOpacity',
                label: '墙壁透明度',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 1,
                step: 0.05,
                group: '墙壁'
            },
            {
                key: 'globalConfig.showBottom',
                label: '显示底部',
                type: 'boolean',
                default: true,
                group: '底部'
            },
            {
                key: 'globalConfig.bottomOpacity',
                label: '底部透明度',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 1,
                step: 0.05,
                group: '底部'
            },
            {
                key: 'globalConfig.showBorder',
                label: '显示边框',
                type: 'boolean',
                default: true,
                group: '边框'
            },
            {
                key: 'globalConfig.borderWidth',
                label: '边框宽度',
                type: 'number',
                default: 2,
                min: 0.5,
                max: 10,
                step: 0.5,
                group: '边框'
            },
            {
                key: 'globalConfig.borderGlow',
                label: '边框发光',
                type: 'boolean',
                default: true,
                group: '边框'
            },
            {
                key: 'globalConfig.animationSpeed',
                label: '动画速度',
                type: 'number',
                default: 1.0,
                min: 0,
                max: 5,
                step: 0.1,
                group: '动画'
            },
            {
                key: 'globalConfig.opacity',
                label: '整体透明度',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 1,
                step: 0.05,
                group: '外观'
            }
        ]
    };
}
