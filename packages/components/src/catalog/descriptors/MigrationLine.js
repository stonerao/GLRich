export function createMetadata() {
    return {
        displayName: '迁移线',
        description: '曲线或显式折线迁移，支持连续底管/源工序粒子、可信区域扫描及外部绝对时间回放',
        icon: '➡️',
        category: 'animations',
        defaultConfig: {
            interactionMode: 'legacy', timeSource: 'internal',
            lines: [
                {
                    id: 'line_1',
                    points: [
                        { x: -5, y: 0, z: 0 },
                        { x: 0, y: 5, z: 0 },
                        { x: 5, y: 0, z: 0 }
                    ]
                },
                {
                    id: 'line_2',
                    points: [
                        { x: 0, y: 0, z: -5 },
                        { x: 0, y: 5, z: 0 },
                        { x: 0, y: 0, z: 5 }
                    ]
                }
            ],
            areas: [],
            markers: [],
            globalConfig: {
                type: 'meshline', pathMode: 'curve', particleCount: 100, particleSize: 2, trailLength: 0.2,
                color: '#00ff00',
                size: 2,
                speed: 1,
                duration: 3000,
                loop: true,
                autoStart: true,
                lineWidth: 2,
                texture: '',
                alphaTexture: '',
                textureRepeat: 4,
                dashArray: 0.1,
                dashRatio: 0.5,
                direction: 1,
                sizeAttenuation: true,
                segments: 200,
                widthMode: 'constant',
                taperRatio: 0.5,
                depthTest: true,
                blending: 'normal'
            }
        },
        methods: [
            { name: 'setAnimationTime', title: '采样绝对时间', description: '秒数可倒退，null 恢复内部时钟；外部时钟优先于逐线播放状态', params: [{ name: 'seconds', type: 'number', required: false }] },
            { name: 'getAnimationState', title: '读取时钟状态' },
            { name: 'addLine', title: '添加迁移线', params: [{ name: 'lineData', type: 'object', required: true }] },
            { name: 'updateLine', title: '修改迁移线', params: [{ name: 'id', type: 'string', required: true }, { name: 'updates', type: 'object', required: true }] },
            { name: 'addArea', title: '添加区域（支持 process 可信预设）', params: [{ name: 'areaData', type: 'object', required: true }] },
            { name: 'startAll', title: '全部开始', description: '开始所有迁移线动画' },
            { name: 'pauseAll', title: '全部暂停', description: '暂停所有迁移线动画' },
            { name: 'stopAll', title: '全部停止', description: '停止所有迁移线动画' },
            {
                name: 'updateData',
                title: '更新迁移线数据',
                description: '批量更新迁移线/区域/点位数据',
                params: [
                    { name: 'data', title: '数据数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        eventDefinitions: [{ name: 'timeChanged', title: '外部绝对时间/内部时钟模式变化' }],
        configSchema: [
            { key: 'globalConfig.type', label: '渲染模式', type: 'select', default: 'meshline', options: ['meshline', 'shader', 'particle', 'process'].map(value => ({ label: value, value })) },
            { key: 'globalConfig.pathMode', label: '路径插值', type: 'select', default: 'curve', options: [{ label: '平滑曲线', value: 'curve' }, { label: '显式折线（道路/轨迹）', value: 'polyline' }] },
            { key: 'timeSource', label: '时间来源', type: 'select', default: 'internal', options: [{ label: '内部播放', value: 'internal' }, { label: '外部绝对秒数', value: 'external' }] },
            { key: 'interactionMode', label: '拾取通道', type: 'select', default: 'legacy', options: [{ label: '兼容旧事件', value: 'legacy' }, { label: '组合统一拾取', value: 'scene' }] },
            { key: 'areas', label: '区域数据', type: 'json', default: [], description: 'process 预设使用 entity 的实际 id/position/size/state/issue/taskCount，effect 和 color 由业务事实提供' },
            {
                key: 'lines',
                label: '线条列表',
                type: 'json',
                default: [],
                description: '通过弹窗统一管理线条与点位，点击保存后整体更新场景线条。'
            },
            {
                key: 'globalConfig.color',
                label: '颜色',
                type: 'color',
                default: '#00ff00'
            },
            {
                key: 'globalConfig.lineWidth',
                label: '线宽',
                type: 'number',
                default: 2,
                min: 0.1,
                max: 20,
                step: 0.1,
                description: '线条粗细（meshline 类型有效）'
            },
            {
                key: 'globalConfig.speed',
                label: '动画流动速度',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 10,
                step: 0.1,
                description: '控制虚线/纹理流动的整体速度'
            },
            {
                key: 'globalConfig.duration',
                label: '单轮循环时间(ms)',
                type: 'number',
                default: 3000,
                min: 500,
                max: 30000,
                step: 100
            },
            {
                key: 'globalConfig.loop',
                label: '循环',
                type: 'boolean',
                default: true
            },
            {
                key: 'globalConfig.autoStart',
                label: '自动开始',
                type: 'boolean',
                default: true
            },
            {
                key: 'globalConfig.texture',
                label: '流动纹理',
                type: 'asset',
                category: 'texture',
                default: '',
                description: '沿线条流动的纹理（箭头/流光等），从资源库选择'
            },
            {
                key: 'globalConfig.alphaTexture',
                label: '透明度纹理',
                type: 'asset',
                category: 'texture',
                default: '',
                description: '控制线条透明度的纹理，从资源库选择'
            },
            {
                key: 'globalConfig.textureRepeat',
                label: '纹理重复次数',
                type: 'number',
                default: 4,
                min: 1,
                max: 50,
                step: 1,
                description: '纹理沿线方向重复次数'
            },
            {
                key: 'globalConfig.direction',
                label: '流动方向',
                type: 'select',
                default: 1,
                options: [
                    { label: '正向（起点→终点）', value: 1 },
                    { label: '反向（终点→起点）', value: -1 }
                ]
            },
            {
                key: 'globalConfig.dashArray',
                label: '虚线周期',
                type: 'number',
                default: 0.1,
                min: 0,
                max: 1,
                step: 0.01,
                description: '0=实线，默认0.1（每10%一段可见dash）'
            },
            {
                key: 'globalConfig.dashRatio',
                label: '可见比例',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 0.99,
                step: 0.05,
                description: '0=全实线，0.9=小圆点流动效果'
            },
            {
                key: 'globalConfig.widthMode',
                label: '宽度模式',
                type: 'select',
                default: 'constant',
                options: [
                    { label: '等宽', value: 'constant' },
                    { label: '渐细', value: 'taper' },
                    { label: '波浪', value: 'wave' }
                ],
                description: '线条宽度沿路径的变化方式（meshline 类型有效）'
            },
            {
                key: 'globalConfig.taperRatio',
                label: '收窄比例',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 1,
                step: 0.05,
                description: '渐细模式下末端宽度与起始宽度的比（0=完全收尖）'
            },
            {
                key: 'globalConfig.sizeAttenuation',
                label: '远近缩放',
                type: 'boolean',
                default: true,
                description: '线宽是否随相机距离缩放'
            },
            {
                key: 'globalConfig.blending',
                label: '混合模式',
                type: 'select',
                default: 'normal',
                options: [
                    { label: '正常', value: 'normal' },
                    { label: '叠加发光', value: 'additive' }
                ]
            },
            {
                key: 'globalConfig.depthTest',
                label: '深度测试',
                type: 'boolean',
                default: true,
                description: '关闭后线条始终可见（不被模型遮挡）'
            },
            {
                key: 'globalConfig.glowIntensity',
                label: '发光强度',
                type: 'number',
                default: 1.5,
                min: 0,
                max: 5,
                step: 0.1,
                description: 'Shader 旧版类型有效'
            }
        ]
    };
}
