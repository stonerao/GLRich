export function createMetadata() {
    return {
        displayName: '粒子系统',
        description: '高级粒子系统，支持动态发射、物理效果、多种发射器形状',
        icon: '✨',
        category: 'effects',
        defaultConfig: {
            preset: '',
            count: 500,
            size: 0.3,
            color: '#ffaa00',
            colorEnd: '',
            opacity: 0.9,
            opacityEnd: 0,
            sizeEnd: 0,
            lifetime: 3.0,
            position: [0, 0, 0],
            speedCoefficient: 1.0,
            texture: '',
            emitter: {
                shape: 'point',
                position: [0, 0, 0],
                range: 0.5,
                width: null,
                height: null,
                depth: null,
                rate: 50,
                autoStart: true,
                direction: [0, 1, 0],
                spread: 90
            },
            physics: {
                gravity: -2.0,
                damping: 0.98,
                velocity: { min: 1, max: 3 },
                rotationSpeed: { min: 0, max: 0 }
            },
            blending: 'additive',
            transparent: true
        },
        methods: [
            { name: 'startEmission', title: '开始发射', description: '开始粒子发射' },
            { name: 'stopEmission', title: '停止发射', description: '停止粒子发射' },
            { name: 'toggleEmission', title: '切换发射', description: '切换粒子发射状态' },
            { name: 'clearParticles', title: '清空粒子', description: '清空当前粒子' },
            { name: 'reset', title: '重置系统', description: '重置粒子系统状态' },
            { name: 'setPreset', title: '设置预设', description: '应用预设参数' },
            { name: 'getStats', title: '获取统计', description: '返回粒子系统统计信息' }
        ],
        configSchema: [
            // ━━ 预设 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'preset',
                label: '效果预设',
                type: 'select',
                group: '预设',
                default: '',
                description: '选择后自动覆盖相关参数，再可二次微调',
                options: [
                    { label: '无（自定义）',   value: '' },
                    { label: '🔥 火焰',        value: 'fire' },
                    { label: '🏕️ 篝火',        value: 'campfire' },
                    { label: '🌋 岩浆',        value: 'lava' },
                    { label: '💨 烟雾',        value: 'smoke' },
                    { label: '💨 蒸汽',        value: 'steam' },
                    { label: '💥 爆炸',        value: 'explosion' },
                    { label: '🌧️ 下雨',        value: 'rain' },
                    { label: '🌧️ 雨滴',        value: 'raindrops' },
                    { label: '❄️ 下雪',        value: 'snow' },
                    { label: '❄️ 雪花',        value: 'snowflakes' },
                    { label: '⛲ 喷泉',        value: 'fountain' },
                    { label: '🌊 瀑布',        value: 'waterfall' },
                    { label: '💦 水花',        value: 'splash' },
                    { label: '🍃 落叶',        value: 'leaves' },
                    { label: '☁️ 云雾',        value: 'cloud' },
                    { label: '⭐ 星星',        value: 'stars' },
                    { label: '🌌 星域',        value: 'starfield' },
                    { label: '🌌 星云',        value: 'nebula' }
                ]
            },

            // ━━ 基础 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'position',
                label: '位置',
                type: 'vector3',
                group: '基础',
                default: [0, 0, 0]
            },
            {
                key: 'count',
                label: '粒子数量',
                type: 'number',
                group: '基础',
                default: 500,
                min: 10,
                max: 50000,
                step: 50,
                description: '池中总粒子数，影响内存占用'
            },
            {
                key: 'lifetime',
                label: '生命周期(秒)',
                type: 'number',
                group: '基础',
                default: 3.0,
                min: 0.1,
                max: 60,
                step: 0.1
            },

            // ━━ 发射器 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'emitter.shape',
                label: '发射器形状',
                type: 'select',
                group: '发射器',
                default: 'point',
                options: [
                    { label: '点', value: 'point' },
                    { label: '球体', value: 'sphere' },
                    { label: '盒子', value: 'box' },
                    { label: '锥形', value: 'cone' }
                ]
            },
            {
                key: 'emitter.rate',
                label: '发射速率(个/秒)',
                type: 'number',
                group: '发射器',
                default: 50,
                min: 1,
                max: 2000,
                step: 10
            },
            {
                key: 'emitter.range',
                label: '发射半径',
                type: 'number',
                group: '发射器',
                default: 0.5,
                min: 0.01,
                max: 50,
                step: 0.1,
                description: '球体/锥形发射器使用此半径'
            },
            {
                key: 'emitter.width',
                label: '范围宽度(X)',
                type: 'number',
                group: '发射器',
                default: null,
                min: 0.1,
                max: 200,
                step: 0.5,
                description: '盒子发射器 X 轴宽度，留空则使用半径×2'
            },
            {
                key: 'emitter.height',
                label: '范围高度(Y)',
                type: 'number',
                group: '发射器',
                default: null,
                min: 0.1,
                max: 200,
                step: 0.5,
                description: '盒子发射器 Y 轴高度，留空则使用半径×2'
            },
            {
                key: 'emitter.depth',
                label: '范围深度(Z)',
                type: 'number',
                group: '发射器',
                default: null,
                min: 0.1,
                max: 200,
                step: 0.5,
                description: '盒子发射器 Z 轴深度，留空则使用半径×2'
            },
            {
                key: 'emitter.direction',
                label: '发射方向',
                type: 'vector3',
                group: '发射器',
                default: [0, 1, 0],
                description: '归一化方向向量，决定粒子主飞行方向'
            },
            {
                key: 'emitter.spread',
                label: '扩散角度(°)',
                type: 'number',
                group: '发射器',
                default: 90,
                min: 0,
                max: 180,
                step: 1,
                description: '0=全部沿方向飞出，90=半球，180=全球'
            },

            // ━━ 外观 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'size',
                label: '起始大小',
                type: 'number',
                group: '外观',
                default: 0.3,
                min: 0.01,
                max: 20,
                step: 0.05
            },
            {
                key: 'color',
                label: '起始颜色',
                type: 'color',
                group: '外观',
                default: '#ffaa00'
            },
            {
                key: 'opacity',
                label: '起始透明度',
                type: 'number',
                group: '外观',
                default: 0.9,
                min: 0,
                max: 1,
                step: 0.05
            },

            // ━━ 生命周期渐变 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'sizeEnd',
                label: '结束大小',
                type: 'number',
                group: '生命周期渐变',
                default: 0,
                min: 0,
                max: 20,
                step: 0.05,
                description: '粒子消亡时的大小，0=逐渐消失'
            },
            {
                key: 'colorEnd',
                label: '结束颜色',
                type: 'color',
                group: '生命周期渐变',
                default: '',
                description: '留空则颜色不渐变'
            },
            {
                key: 'opacityEnd',
                label: '结束透明度',
                type: 'number',
                group: '生命周期渐变',
                default: 0,
                min: 0,
                max: 1,
                step: 0.05
            },

            // ━━ 物理 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'speedCoefficient',
                label: '速度系数',
                type: 'number',
                group: '物理',
                default: 1.0,
                min: 0.1,
                max: 10,
                step: 0.1
            },
            {
                key: 'physics.velocity.min',
                label: '最小速度',
                type: 'number',
                group: '物理',
                default: 1,
                min: 0,
                max: 100,
                step: 0.5
            },
            {
                key: 'physics.velocity.max',
                label: '最大速度',
                type: 'number',
                group: '物理',
                default: 3,
                min: 0,
                max: 100,
                step: 0.5
            },
            {
                key: 'physics.gravity',
                label: '重力',
                type: 'number',
                group: '物理',
                default: -2.0,
                min: -50,
                max: 50,
                step: 0.5,
                description: '负值向下，0=无重力，正值向上'
            },
            {
                key: 'physics.damping',
                label: '阻力系数',
                type: 'number',
                group: '物理',
                default: 0.98,
                min: 0.5,
                max: 1.0,
                step: 0.01,
                description: '每帧速度衰减倍率，1=无阻力'
            },
            {
                key: 'physics.rotationSpeed.min',
                label: '最小自转速度(°/s)',
                type: 'number',
                group: '物理',
                default: 0,
                min: -720,
                max: 720,
                step: 10
            },
            {
                key: 'physics.rotationSpeed.max',
                label: '最大自转速度(°/s)',
                type: 'number',
                group: '物理',
                default: 0,
                min: -720,
                max: 720,
                step: 10
            },

            // ━━ 渲染 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'blending',
                label: '混合模式',
                type: 'select',
                group: '渲染',
                default: 'additive',
                options: [
                    { label: '正常', value: 'normal' },
                    { label: '加法（发光）', value: 'additive' },
                    { label: '正片叠底', value: 'multiply' },
                    { label: '滤色', value: 'screen' }
                ]
            },

            // ━━ 纹理 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            {
                key: 'texture',
                label: '粒子纹理',
                type: 'asset',
                group: '纹理',
                default: '',
                category: 'texture',
                description: '从资源库选择图片作为粒子形状'
            }
        ]
    };
}
