export function createMetadata() {
    return {
        displayName: '热力图',
        description: '基于点位数据生成平面或模型表面热力贴图，支持颜色梯度、阈值和点位辅助显示',
        icon: '🔥',
        category: 'effects',
        defaultConfig: {
            data: [
                { x: -6, z: -3, value: 10 },
                { x: -2, z: 1, value: 35 },
                { x: 1, z: -2, value: 55 },
                { x: 4, z: 3, value: 80 },
                { x: 7, z: -1, value: 95 }
            ],
            renderMode: 'plane',
            projectionAxis: 'auto',
            surfaceTarget: {
                componentId: '',
                meshName: ''
            },
            size: 2,
            sizeByValue: true,
            minSize: 0.5,
            maxSize: 6,
            threshold: 0,
            minValue: null,
            maxValue: null,
            resolution: 256,
            maxHeatPoints: 1024,
            padding: 1.5,
            opacity: 0.78,
            blending: 'additive',
            softness: 0.72,
            intensity: 1.15,
            coreIntensity: 0.55,
            lowCutoff: 0.02,
            contourSteps: 0,
            falloff: 'gaussian',
            height: 0,
            heightEnabled: false,
            heightMode: 'surface',
            heightByValue: true,
            minHeight: 0,
            maxHeight: 20,
            heightCurve: 'linear',
            heightSegments: 96,
            overlayOffset: 0.04,
            showPointMarkers: false,
            pointMarkerSize: 0.35,
            pointMarkerOpacity: 0.92,
            colors: ['#102a6b', '#00b8ff', '#29f0b4', '#ffe066', '#ff8c42', '#ff3b30'],
            thresholds: []
        },
        methods: [
            {
                name: 'updateData',
                title: '更新热力数据',
                description: '批量更新热力图数据',
                params: [
                    { name: 'data', title: '热力数据数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            },
            {
                name: 'sampleHeatAtWorldPosition',
                title: '采样热力值',
                description: '按世界坐标采样当前热力值',
                params: [
                    { name: 'worldPosition', title: '世界坐标', type: 'object', required: true }
                ]
            },
            { name: 'getLegendStops', title: '获取图例', description: '获取热力图图例色带数据' },
            { name: 'getLastRenderInfo', title: '获取渲染信息', description: '获取最近一次渲染统计信息' }
        ],
        configSchema: [
            {
                key: 'data',
                label: '热力数据',
                type: 'json',
                default: [],
                group: '数据',
                description: '数组项支持 { x, y, z, value, size, height } 或 [x, y, z, value]'
            },
            {
                key: 'maxHeatPoints',
                label: '最大点数',
                type: 'number',
                group: '数据',
                default: 1024,
                min: 1,
                max: 4096,
                step: 1,
                description: '超出上限时仅保留前 N 个点，避免大数据量时编辑器卡顿'
            },
            {
                key: 'renderMode',
                label: '渲染模式',
                type: 'select',
                group: '渲染',
                default: 'plane',
                options: [
                    { label: '平面热力', value: 'plane' },
                    { label: '模型表面', value: 'surface' }
                ]
            },
            {
                key: 'projectionAxis',
                label: '投射平面',
                type: 'select',
                group: '渲染',
                default: 'auto',
                options: [
                    { label: '自动', value: 'auto' },
                    { label: 'XZ 平面', value: 'xz' },
                    { label: 'XY 平面', value: 'xy' },
                    { label: 'YZ 平面', value: 'yz' }
                ],
                description: '平面模式下决定热力图铺设方向；模型表面模式下用于生成投射坐标'
            },
            {
                key: 'surfaceTarget.componentId',
                label: '目标模型',
                type: 'select',
                group: '投射',
                default: '',
                options: [],
                description: '选择要贴附热力图的模型组件'
            },
            {
                key: 'surfaceTarget.meshName',
                label: '目标 Mesh',
                type: 'select',
                group: '投射',
                default: '',
                options: [],
                description: '可选，指定模型中的单个 Mesh'
            },
            {
                key: 'resolution',
                label: '纹理分辨率',
                type: 'number',
                group: '渲染',
                default: 256,
                min: 32,
                max: 1024,
                step: 32,
                description: '分辨率越高边缘越平滑，但会增加计算和显存开销'
            },
            {
                key: 'padding',
                label: '平面边距',
                type: 'number',
                group: '渲染',
                default: 1.5,
                min: 0,
                max: 100,
                step: 0.1,
                description: '仅平面模式使用，在点位包围盒外额外扩展热力范围'
            },
            {
                key: 'overlayOffset',
                label: '表面偏移',
                type: 'number',
                group: '投射',
                default: 0.04,
                min: -5,
                max: 5,
                step: 0.01,
                description: '模型表面模式下沿法线偏移，避免与原模型出现 Z-fighting'
            },
            {
                key: 'size',
                label: '基础半径',
                type: 'number',
                group: '大小',
                default: 2,
                min: 0.1,
                max: 20,
                step: 0.1
            },
            {
                key: 'sizeByValue',
                label: '按值缩放',
                type: 'boolean',
                group: '大小',
                default: true,
                description: '开启后根据 value 在最小/最大半径之间插值'
            },
            {
                key: 'minSize',
                label: '最小半径',
                type: 'number',
                group: '大小',
                default: 0.5,
                min: 0.05,
                max: 20,
                step: 0.05
            },
            {
                key: 'maxSize',
                label: '最大半径',
                type: 'number',
                group: '大小',
                default: 6,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'falloff',
                label: '衰减曲线',
                type: 'select',
                group: '大小',
                default: 'gaussian',
                options: [
                    { label: '高斯', value: 'gaussian' },
                    { label: '线性', value: 'linear' }
                ]
            },
            {
                key: 'threshold',
                label: '显示阈值',
                type: 'number',
                group: '阈值',
                default: 0,
                min: -10000,
                max: 10000,
                step: 0.1,
                description: '低于该 value 的点将被过滤'
            },
            {
                key: 'minValue',
                label: '最小值（归一化）',
                type: 'number',
                group: '阈值',
                default: 0,
                min: -10000,
                max: 10000,
                step: 0.1
            },
            {
                key: 'maxValue',
                label: '最大值（归一化）',
                type: 'number',
                group: '阈值',
                default: 100,
                min: -10000,
                max: 10000,
                step: 0.1
            },
            {
                key: 'height',
                label: '默认高度',
                type: 'number',
                group: '外观',
                default: 0,
                min: -1000,
                max: 1000,
                step: 0.1,
                description: '当数据点未提供 y 值时使用该高度'
            },
            {
                key: 'heightEnabled',
                label: '启用高度',
                type: 'boolean',
                group: '高度',
                default: false,
                description: '开启后按 value 生成热力图高度'
            },
            {
                key: 'heightMode',
                label: '高度模式',
                type: 'select',
                group: '高度',
                default: 'surface',
                options: [
                    { label: '热力面起伏', value: 'surface' },
                    { label: '点位抬升', value: 'marker' }
                ],
                description: '热力面起伏仅在平面热力模式生效'
            },
            {
                key: 'heightByValue',
                label: '按数值生成',
                type: 'boolean',
                group: '高度',
                default: true,
                description: '开启后根据 value 映射高度；单点 height 字段优先'
            },
            {
                key: 'minHeight',
                label: '最小高度',
                type: 'number',
                group: '高度',
                default: 0,
                min: -1000,
                max: 1000,
                step: 0.1
            },
            {
                key: 'maxHeight',
                label: '最大高度',
                type: 'number',
                group: '高度',
                default: 20,
                min: -1000,
                max: 1000,
                step: 0.1
            },
            {
                key: 'heightCurve',
                label: '高度曲线',
                type: 'select',
                group: '高度',
                default: 'linear',
                options: [
                    { label: '线性', value: 'linear' },
                    { label: '平滑', value: 'smoothstep' },
                    { label: '增强低值', value: 'sqrt' }
                ]
            },
            {
                key: 'heightSegments',
                label: '高度精度',
                type: 'number',
                group: '高度',
                default: 96,
                min: 1,
                max: 160,
                step: 1,
                description: '数值越高起伏越细腻，但顶点数量会增加'
            },
            {
                key: 'opacity',
                label: '透明度',
                type: 'number',
                group: '外观',
                default: 0.78,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'blending',
                label: '混合模式',
                type: 'select',
                group: '外观',
                default: 'additive',
                options: [
                    { label: '叠加', value: 'additive' },
                    { label: '正常', value: 'normal' },
                    { label: '相乘', value: 'multiply' },
                    { label: '滤色', value: 'screen' }
                ]
            },
            {
                key: 'softness',
                label: '边缘柔化',
                type: 'number',
                group: '外观',
                default: 0.72,
                min: 0.05,
                max: 1,
                step: 0.01
            },
            {
                key: 'intensity',
                label: '整体强度',
                type: 'number',
                group: '外观',
                default: 1.15,
                min: 0.1,
                max: 3,
                step: 0.05
            },
            {
                key: 'coreIntensity',
                label: '核心增强',
                type: 'number',
                group: '外观',
                default: 0.55,
                min: 0,
                max: 2,
                step: 0.05
            },
            {
                key: 'lowCutoff',
                label: '低值裁剪',
                type: 'number',
                group: '外观',
                default: 0.02,
                min: 0,
                max: 1,
                step: 0.01,
                description: '小于该归一化值的像素直接透明'
            },
            {
                key: 'contourSteps',
                label: '等值分层',
                type: 'number',
                group: '外观',
                default: 0,
                min: 0,
                max: 32,
                step: 1,
                description: '大于 1 时启用阶梯式等值分层效果'
            },
            {
                key: 'showPointMarkers',
                label: '显示点位标记',
                type: 'boolean',
                group: '辅助',
                default: false
            },
            {
                key: 'pointMarkerSize',
                label: '点位尺寸',
                type: 'number',
                group: '辅助',
                default: 0.35,
                min: 0.05,
                max: 10,
                step: 0.05
            },
            {
                key: 'pointMarkerOpacity',
                label: '点位透明度',
                type: 'number',
                group: '辅助',
                default: 0.92,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'colors',
                label: '颜色梯度',
                type: 'json',
                group: '颜色',
                default: ['#102a6b', '#00b8ff', '#29f0b4', '#ffe066', '#ff8c42', '#ff3b30'],
                description: '支持纯颜色数组，或 [{ stop, color }] 形式的渐变定义'
            },
            {
                key: 'thresholds',
                label: '阈值颜色映射',
                type: 'json',
                group: '颜色',
                default: [],
                description: '按值分段着色，格式：[{ value, color }]；存在时优先于渐变色带'
            }
        ]
    };
}
