import { catalogMethodDefinitions } from '../defaults/PointTypeMarkerManager.js';

export function createMetadata() {
    return {
        displayName: '多类型点位管理',
        description: '支持多类型点位展示与管理，类型可绑定模型或静态图并使用实例化渲染',
        icon: '🧭',
        category: 'markers',
        defaultConfig: {
            maxPoints: 1000,
            imageSize: 1,
            imageTintEnabled: false,
            modelFitSize: 1,
            imageBillboard: true,
            enableInteraction: true,
            types: [
                {
                    id: 'default',
                    name: '默认类型',
                    resourceType: 'image',
                    resourceUrl: '',
                    color: '#07a6ff',
                    size: 2,
                    scale: 1,
                    offset: [0, 0, 0],
                    visible: true
                }
            ],
            points: [],
            dataSnapshot: null,
            dataMapping: {
                enabled: false,
                template: 'separate',
                paths: {
                    types: 'types',
                    points: 'points',
                    list: 'list',
                    groupedPoints: 'points'
                },
                typeFields: {
                    id: 'id',
                    name: 'name',
                    resourceType: 'resourceType',
                    resourceUrl: 'resourceUrl',
                    color: 'color',
                    size: 'size',
                    scale: 'scale',
                    offset: 'offset',
                    visible: 'visible'
                },
                pointFields: {
                    id: 'id',
                    name: 'name',
                    typeId: 'typeId',
                    position: 'position',
                    x: 'x',
                    y: 'y',
                    z: 'z',
                    scale: 'scale',
                    offset: 'offset',
                    color: 'color',
                    visible: 'visible',
                    data: 'data'
                }
            },
            stateStyles: {
                normal: {
                    color: null,
                    scaleMultiplier: 1,
                    opacity: 1,
                    offset: [0, 0, 0]
                },
                hover: {
                    color: '#1d4ed8',
                    scaleMultiplier: 1.1,
                    opacity: 1,
                    offset: [0, 0, 0]
                },
                click: {
                    color: '#ef4444',
                    scaleMultiplier: 1.2,
                    opacity: 1,
                    offset: [0, 0, 0]
                },
                highlight: {
                    color: '#facc15',
                    scaleMultiplier: 1.25,
                    opacity: 1,
                    offset: [0, 0, 0]
                }
            }
        },
        methods: catalogMethodDefinitions,
        configSchema: [
            {
                key: 'maxPoints',
                label: '最大点位数',
                type: 'number',
                default: 1000,
                min: 1,
                max: 100000,
                step: 1
            },
            {
                key: 'imageSize',
                label: '图片基础尺寸',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.01
            },
            {
                key: 'imageTintEnabled',
                label: '图片启用颜色着色',
                type: 'boolean',
                default: false
            },
            {
                key: 'modelFitSize',
                label: '模型拟合尺寸',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.01
            },
            {
                key: 'imageBillboard',
                label: '图片始终朝向相机',
                type: 'boolean',
                default: true
            },
            {
                key: 'enableInteraction',
                label: '启用鼠标交互',
                type: 'boolean',
                default: true
            },
            {
                key: 'types',
                label: '类型配置 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '类型数组，支持 image/model、颜色、缩放、偏移等配置'
            },
            {
                key: 'points',
                label: '点位数据 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '点位数组，支持 typeId、position、data 与点位级覆盖字段'
            },
            {
                key: 'dataSnapshot',
                label: '映射数据快照 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '由数据绑定写入的原始数据，结合 dataMapping 自动映射到 types/points'
            },
            {
                key: 'dataMapping',
                label: '数据映射配置 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '配置 separate/list/grouped 模板、路径与字段映射规则'
            },
            {
                key: 'stateStyles',
                label: '状态样式 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '支持 normal/hover/click/highlight 状态样式'
            }
        ]
    };
}
