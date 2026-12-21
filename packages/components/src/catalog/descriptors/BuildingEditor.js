export function createMetadata() {
    return {
        displayName: '点位管理器',
        description: '管理三维空间点位，支持手动添加、拾取添加、批量删除与坐标编辑',
        icon: '📍',
        category: 'markers',
        defaultConfig: {
            points: [],
            pointSize: 1,
            highlightColor: 0xffff00,
            enableRightClick: false,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: 1
        },
        configSchema: [
            {
                key: 'points',
                label: '点位数据 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '支持 [{id,name,position:[x,y,z]}] 或 [{id,name,position:{x,y,z}}]'
            },
            {
                key: 'pointSize',
                label: '点位尺寸',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'highlightColor',
                label: '高亮颜色',
                type: 'color',
                default: '#ffff00'
            },
            {
                key: 'enableRightClick',
                label: '启用右键添加事件',
                type: 'boolean',
                default: false
            }
        ],
        methods: [
            {
                name: 'addPoint',
                title: '添加点位',
                description: '新增一个点位',
                params: [
                    { name: 'pointData', title: '点位数据', type: 'object', required: true },
                    { name: 'triggerEvent', title: '触发事件', type: 'boolean', required: false }
                ]
            },
            {
                name: 'updatePoint',
                title: '更新点位',
                description: '按点位ID更新点位',
                params: [
                    { name: 'id', title: '点位ID', type: 'string', required: true },
                    { name: 'updates', title: '更新数据', type: 'object', required: true }
                ]
            },
            {
                name: 'removePoint',
                title: '删除点位',
                description: '按点位ID删除点位',
                params: [
                    { name: 'id', title: '点位ID', type: 'string', required: true },
                    { name: 'triggerEvent', title: '触发事件', type: 'boolean', required: false }
                ]
            },
            { name: 'getAllPoints', title: '获取全部点位', description: '返回全部点位数据' },
            { name: 'clearPoints', title: '清空点位', description: '删除全部点位' },
            {
                name: 'updateData',
                title: '更新点位数据',
                description: '批量更新点位数据',
                params: [
                    { name: 'data', title: '点位数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        events: [
            'addPoint',
            'updatePoint',
            'removePoint',
            'getAllPoints',
            'clearPoints'
        ]
    };
}
