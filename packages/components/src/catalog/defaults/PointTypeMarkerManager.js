export const catalogMethodDefinitions = [
        {
            name: 'getAllPoints',
            title: '获取全部点位',
            description: '返回当前组件内所有点位数据',
            params: []
        },
        {
            name: 'setAllVisible',
            title: '设置全部点位显隐',
            description: '统一设置所有点位的显示或隐藏状态',
            params: [
                {
                    name: 'visible',
                    title: '是否显示',
                    description: 'true 显示，false 隐藏',
                    type: 'boolean',
                    required: false,
                    defaultValue: true
                }
            ]
        },
        {
            name: 'setTypeVisible',
            title: '设置类型显隐',
            description: '设置指定类型点位的显示或隐藏状态',
            params: [
                {
                    name: 'typeId',
                    title: '类型ID',
                    description: '目标类型的唯一标识',
                    type: 'string',
                    required: true
                },
                {
                    name: 'visible',
                    title: '是否显示',
                    description: 'true 显示，false 隐藏',
                    type: 'boolean',
                    required: false,
                    defaultValue: true
                }
            ]
        },
        {
            name: 'updateTypePoints',
            title: '更新类型点位数据',
            description: '批量更新指定类型点位的 data 字段',
            params: [
                {
                    name: 'typeId',
                    title: '类型ID',
                    description: '目标类型的唯一标识',
                    type: 'string',
                    required: true
                },
                {
                    name: 'payload',
                    title: '更新数据',
                    description: '用于合并或替换的对象数据',
                    type: 'object',
                    required: true,
                    defaultValue: {}
                },
                {
                    name: 'options',
                    title: '更新选项',
                    description: 'mode=merge|replace，默认 merge',
                    type: 'object',
                    required: false,
                    defaultValue: { mode: 'merge' }
                }
            ]
        },
        {
            name: 'setPointState',
            title: '设置点位状态',
            description: '设置单个点位为 hover/click/highlight 状态',
            params: [
                {
                    name: 'pointId',
                    title: '点位ID',
                    description: '目标点位的唯一标识',
                    type: 'string',
                    required: true
                },
                {
                    name: 'state',
                    title: '状态名称',
                    description: '可选: hover / click / highlight',
                    type: 'string',
                    required: true
                },
                {
                    name: 'active',
                    title: '是否激活',
                    description: 'true 激活该状态，false 清除该状态',
                    type: 'boolean',
                    required: false,
                    defaultValue: true
                }
            ]
        },
        {
            name: 'clearPointState',
            title: '清除点位状态',
            description: '清除单个点位的 hover/click/highlight 状态',
            params: [
                {
                    name: 'pointId',
                    title: '点位ID',
                    description: '目标点位的唯一标识',
                    type: 'string',
                    required: true
                }
            ]
        },
        {
            name: 'clearAllStates',
            title: '清除全部状态',
            description: '清除所有点位的状态标记',
            params: []
        }
    ];
