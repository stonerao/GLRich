export function createMetadata() {
    return {
        displayName: '路侧设备管理',
        description: '路网及道路设施与挂载设备管理（支持资源URL、拾取与拖拽）',
        icon: '🚦',
        category: 'traffic',
        defaultConfig: {
            coordinateSystem: {
                mode: 'xyz',
                originLngLatAlt: [0, 0, 0],
                axis: 'xEast_yUp_zNorth',
                fitting: {
                    method: 'none',
                    controlPoints: []
                }
            },
            devices: [],
            dracoDecoderPath: '/draco/',
            imageSize: 2,
            modelFitBoxSize: 5
        },
        methods: [
            {
                name: 'updateData',
                title: '更新设备数据',
                description: '批量更新设备列表；当传入 [{id/name,x,y,z}] 时按已有设备 ID 或名称更新位置',
                params: [
                    { name: 'data', title: '设备数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            },
            {
                name: 'updateDevicePositions',
                title: '更新设备位置',
                description: '按设备 ID 或名称批量更新位置，数据格式 [{ id, name, x, y, z }]',
                params: [
                    { name: 'data', title: '位置数组', type: 'array', required: true }
                ]
            },
            {
                name: 'getDeviceObject',
                title: '获取设备对象',
                description: '按设备ID获取三维对象',
                params: [
                    { name: 'deviceId', title: '设备ID', type: 'string', required: true }
                ]
            }
        ],
        configSchema: [
            {
                key: 'coordinateSystem.mode',
                label: '坐标模式',
                type: 'select',
                default: 'xyz',
                options: [
                    { label: '三维坐标 (XYZ)', value: 'xyz' },
                    { label: '经纬度备注 (Geo)→最终保存XYZ', value: 'geo' }
                ]
            },
            {
                key: 'coordinateSystem.originLngLatAlt',
                label: 'ENU 原点 (lng/lat/alt)',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'dracoDecoderPath',
                label: 'Draco 解码器路径',
                type: 'text',
                default: '/draco/',
                placeholder: '/draco/'
            },
            {
                key: 'imageSize',
                label: '图片尺寸',
                type: 'number',
                default: 2,
                min: 0.1,
                max: 100,
                step: 0.1
            },
            {
                key: 'modelFitBoxSize',
                label: '模型自适应盒子大小',
                type: 'number',
                default: 5,
                min: 0.1,
                max: 1000,
                step: 0.1,
                description: '将加载的模型整体缩放进该大小的立方体内（世界单位）'
            }
        ]
    };
}
