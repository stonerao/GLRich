import { catalogDefaultConfig } from '../defaults/RealtimeEntityTracker.js';
import { industrialTrackingMethods, trackingEvents } from '../../tracking/RealtimeEntityTracker/industrial/config.js';

export function createMetadata() {
    return {
        displayName: '实时实体跟踪',
        description: '接入通用实时位置或固定工业会话；支持源比例 LOD、业务卡片、路线轨迹、远景人员聚合、相机跟随及历史所有权',
        icon: '📡',
        category: 'traffic',
        defaultConfig: catalogDefaultConfig,
        methods: [
            ...industrialTrackingMethods,
            { name: 'updateData', title: '更新通用实时实体', params: [{ name: 'data', type: 'array', required: true }] },
            { name: 'setData', title: '替换通用实时实体', params: [{ name: 'data', type: 'array', required: true }] },
            ...['followEntity', 'focusEntity', 'selectEntity'].map(name => ({ name, title: name, params: [{ name: 'id', type: 'string', required: true }] })),
            { name: 'unfollowEntity', title: '取消跟随' }
        ],
        eventDefinitions: trackingEvents,
        configSchema: [
            { key: 'industrial.enabled', label: '使用工业会话与源模型', type: 'boolean', default: false },
            { key: 'industrial.timeDomain', label: '工业时间域', type: 'select', default: 'operations', options: [{ label: '运行（900 秒）', value: 'operations' }] },
            { key: 'industrial.factoryModelRef', label: '厂区模型组件引用', type: 'string', default: '' },
            { key: 'industrial.types', label: '实体类型', type: 'json', default: ['vehicle', 'person', 'device'] },
            { key: 'industrial.entityIds', label: '配置实体范围（空数组为全部）', type: 'json', default: [], description: '持久化来源范围。临时显隐使用 setVisibleEntities/setEntityVisible，不写工程；运行态空数组隐藏全部，null 恢复筛选。' },
            { key: 'industrial.category', label: '当前分类', type: 'select', default: 'all', options: ['all', 'person', 'vehicle', 'device'].map(value => ({ label: value, value })) },
            { key: 'industrial.models', label: '分类模型与 LOD', type: 'json', default: catalogDefaultConfig.industrial.models, description: '每类配置modelRef或受控url、levels[{node,distance}]、hysteresis、scale/rotation/offset；保持源坐标，不进行fit。' },
            { key: 'industrial.models.vehicle.url', label: '车辆模型资源', type: 'asset', category: 'model', default: '' },
            { key: 'industrial.models.person.url', label: '人员模型资源', type: 'asset', category: 'model', default: '' },
            { key: 'industrial.renderLayer', label: '业务模型渲染层', type: 'number', default: 3, min: 0, max: 31 },
            { key: 'industrial.labelLayer', label: '业务标签渲染层', type: 'number', default: 2, min: 0, max: 31 },
            { key: 'industrial.labels.enabled', label: '业务卡片', type: 'boolean', default: true },
            { key: 'industrial.labels.bounds', label: '标签 CSS 可用矩形', type: 'json', default: null },
            { key: 'industrial.aggregation.enabled', label: '远景人员聚合', type: 'boolean', default: true },
            { key: 'industrial.aggregation.distance', label: '人员聚合距离', type: 'number', default: 550, min: 1 },
            { key: 'industrial.selection.deviceFence', label: '装置源选中围栏', type: 'boolean', default: true },
            { key: 'industrial.selection.route', label: '选中实体规划路线', type: 'boolean', default: true },
            { key: 'industrial.selection.history', label: '选中实体最近 120 秒轨迹', type: 'boolean', default: true },
            { key: 'industrial.selection.restrictedZones', label: '异常情景隔离区域', type: 'boolean', default: true },
            { key: 'industrial.picking', label: '源拾取策略', type: 'json', default: catalogDefaultConfig.industrial.picking },
            {
                key: 'model.url',
                label: '实体模型',
                type: 'asset',
                category: 'model',
                default: '',
                placeholder: '/models/entity.glb',
                description: '通用模式共享此模型并实例化；工业模式使用 industrial.models 中逐类型模型和原始 LOD'
            },
            {
                key: 'model.fitSize',
                label: '模型适配尺寸',
                type: 'number',
                default: 1.8,
                min: 0.01,
                max: 200,
                step: 0.1
            },
            {
                key: 'model.scale',
                label: '模型缩放',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.1
            },
            {
                key: 'model.rotation',
                label: '模型旋转修正',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'animation.duration',
                label: '移动动画时长(ms)',
                type: 'number',
                default: 900,
                min: 0,
                max: 10000,
                step: 100
            },
            {
                key: 'coordinateSystem.mode',
                label: '坐标模式',
                type: 'select',
                default: 'auto',
                options: [
                    { label: '自动', value: 'auto' },
                    { label: '本地 XYZ', value: 'local' },
                    { label: '经纬度 ENU', value: 'geo-origin' },
                    { label: '经纬度拟合', value: 'geo-fit' }
                ]
            },
            {
                key: 'coordinateSystem.originLngLatAlt',
                label: '经纬度原点(lng/lat/alt)',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'label.enabled',
                label: '显示标签',
                type: 'boolean',
                default: true
            },
            {
                key: 'label.template',
                label: '标签模板',
                type: 'text',
                default: '{name}\\n{status}',
                description: '支持 {name}、{status}、{battery} 等字段占位'
            },
            {
                key: 'info.template',
                label: '点击信息模板',
                type: 'text',
                default: '{name}\\n状态：{status}\\n速度：{speed}\\n电量：{battery}%'
            },
            {
                key: 'follow.enabled',
                label: '启用视角跟随',
                type: 'boolean',
                default: false
            },
            {
                key: 'follow.entityId',
                label: '跟随实体ID',
                type: 'text',
                default: ''
            },
            {
                key: 'follow.offset',
                label: '跟随视角偏移',
                type: 'vector3',
                default: [0, 12, 28]
            },
            {
                key: 'stale.timeout',
                label: '离线超时(ms)',
                type: 'number',
                default: 5000,
                min: 0,
                max: 120000,
                step: 1000
            }
        ]
    };
}
