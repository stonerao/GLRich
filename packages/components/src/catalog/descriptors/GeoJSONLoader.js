import { cloneGeojsonCityDemo } from '../defaults/geojsonCityDemo.js';

export function createMetadata() {
    return {
        displayName: '数据城市',
        description: '加载 GeoJSON 城市或行政区边界并生成可交互的 3D 数据城市',
        icon: '🗺️',
        category: 'loaders',
        defaultConfig: {
            url: '',
            data: cloneGeojsonCityDemo(),
            sourceType: 'inline',
            coordinateSystem: {
                centerMode: 'auto',
                center: [121.4737, 31.2304],
                scale: 1,
                fitSize: 240,
                flipY: true
            },
            regionKey: 'adcode',
            regionNameKey: 'name',
            geometry: {
                height: 8
            },
            style: {
                fillColor: '#1f6fff',
                topColor: '#49d3ff',
                sideColor: '#0d3f8f',
                lineColor: '#9fefff',
                opacity: 0.95
            },
            visualMapping: {
                enabled: true,
                field: 'value',
                colorRange: ['#2446ff', '#49f3ff'],
                heightRange: [4, 18],
                nullColor: '#1f2a44'
            },
            label: {
                enabled: false,
                mode: 'selected',
                visibleRegionIds: [],
                field: 'name',
                color: '#ffffff',
                fontSize: 22,
                offsetY: 3
            },
            interaction: {
                hoverEnabled: true,
                selectEnabled: true,
                multiSelect: false,
                focusOnClick: false,
                hoverColor: '#ffffff',
                selectedColor: '#00ffd0'
            },
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
        },
        methods: [
            { name: 'reload', title: '重新加载', description: '重新加载 GeoJSON 数据源' },
            {
                name: 'setData',
                title: '设置 GeoJSON 数据',
                description: '直接用 GeoJSON FeatureCollection 替换当前区域数据',
                params: [{ name: 'featureCollection', title: 'GeoJSON 数据', type: 'object', required: true }]
            },
            {
                name: 'updateData',
                title: '更新区域指标',
                description: '按区域 ID 更新颜色、高度或业务数值',
                params: [{ name: 'dataList', title: '指标列表', type: 'array', required: true }]
            },
            {
                name: 'focusRegion',
                title: '聚焦区域',
                description: '相机聚焦到指定城市/区域',
                params: [{ name: 'regionId', title: '区域 ID', type: 'string', required: true }]
            },
            {
                name: 'setSelectedRegions',
                title: '设置选中区域',
                description: '设置当前选中的区域 ID 列表',
                params: [{ name: 'ids', title: '区域 ID 列表', type: 'array', required: true }]
            },
            { name: 'clearSelection', title: '清空选中', description: '清空当前选中区域' }
        ],
        configSchema: [
            {
                key: 'url',
                label: 'GeoJSON URL',
                type: 'asset',
                category: 'geojson',
                placeholder: '/mock/geojson-city-demo.json',
                description: 'sourceType=url 时生效，可手动输入或从资源库选择 GeoJSON/JSON 文件'
            },
            {
                key: 'sourceType',
                label: '数据源类型',
                type: 'select',
                default: 'inline',
                options: [
                    { label: 'URL', value: 'url' },
                    { label: '内联 JSON', value: 'inline' }
                ]
            },
            {
                key: 'regionKey',
                label: '区域主键字段',
                type: 'text',
                placeholder: 'adcode'
            },
            {
                key: 'regionNameKey',
                label: '区域名称字段',
                type: 'text',
                placeholder: 'name'
            },
            {
                key: 'coordinateSystem.centerMode',
                label: '居中模式',
                type: 'select',
                default: 'auto',
                options: [
                    { label: '自动居中', value: 'auto' },
                    { label: '手动中心', value: 'manual' }
                ],
                description: '自动居中会根据 GeoJSON 范围计算中心点，把数据城市占地中心投影到 0,0,0'
            },
            {
                key: 'coordinateSystem.center',
                label: '坐标中心',
                type: 'vector2',
                default: [0, 0],
                labels: ['经度', '纬度'],
                step: 0.000001,
                description: '设置 GeoJSON 投影中心点'
            },
            {
                key: 'coordinateSystem.scale',
                label: '坐标缩放',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 20,
                step: 0.1,
                hiddenInBasicPanel: true
            },
            {
                key: 'coordinateSystem.fitSize',
                label: '适配尺寸',
                type: 'number',
                default: 240,
                min: 20,
                max: 2000,
                step: 10
            },
            {
                key: 'geometry.height',
                label: '默认高度',
                type: 'number',
                default: 8,
                min: 0.5,
                max: 50,
                step: 0.5
            },
            {
                key: 'style.topColor',
                label: '顶面颜色',
                type: 'color',
                default: '#49d3ff'
            },
            {
                key: 'style.sideColor',
                label: '侧面颜色',
                type: 'color',
                default: '#0d3f8f'
            },
            {
                key: 'style.lineColor',
                label: '描边颜色',
                type: 'color',
                default: '#9fefff'
            },
            {
                key: 'style.opacity',
                label: '透明度',
                type: 'number',
                default: 0.95,
                min: 0.1,
                max: 1,
                step: 0.01
            },
            {
                key: 'visualMapping.enabled',
                label: '启用指标映射',
                type: 'boolean',
                default: true
            },
            {
                key: 'visualMapping.field',
                label: '指标字段',
                type: 'text',
                placeholder: 'value'
            },
            {
                key: 'visualMapping.colorRange',
                label: '颜色映射',
                type: 'colorRange',
                default: ['#1d4ed8', '#ef4444'],
                labels: ['低值颜色', '高值颜色'],
                description: '根据指标值在两个颜色之间插值',
                hiddenInBasicPanel: true
            },
            {
                key: 'visualMapping.heightRange',
                label: '高度映射',
                type: 'numberRange',
                default: [4, 40],
                labels: ['最小高度', '最大高度'],
                step: 0.5,
                description: '根据指标值在最小/最大高度之间插值',
                hiddenInBasicPanel: true
            },
            {
                key: 'label.enabled',
                label: '显示标签',
                type: 'boolean',
                default: false,
                hiddenInBasicPanel: true
            },
            {
                key: 'label.mode',
                label: '标签显示模式',
                type: 'select',
                default: 'selected',
                options: [
                    { label: '选中区域', value: 'selected' },
                    { label: '全部区域', value: 'all' }
                ],
                hiddenInBasicPanel: true
            },
            {
                key: 'label.visibleRegionIds',
                label: '显示标签区域 ID',
                type: 'json',
                default: [],
                hiddenInBasicPanel: true
            },
            {
                key: 'label.field',
                label: '标签字段',
                type: 'text',
                placeholder: 'name'
            },
            {
                key: 'interaction.focusOnClick',
                label: '点击后聚焦',
                type: 'boolean',
                default: false
            }
        ]
    };
}
