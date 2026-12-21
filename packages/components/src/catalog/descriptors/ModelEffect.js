export function createMetadata() {
    return {
        displayName: '模型效果',
        description: '绑定 ModelLoader 后，将目标 Mesh 统一替换为共享 ShaderMaterial，并通过 geometry attribute 写入 Mesh effectId 以驱动透明、高亮和扫光效果',
        icon: 'effect',
        category: 'effects',
        defaultConfig: {
            modelLoaderId: '',
            enabled: true,
            applyOnLoad: true,
            base: {
                enabled: true,
                target: { mode: 'all' },
                color: '#2f86ff',
                opacity: 0.28
            },
            highlight: {
                enabled: false,
                target: { mode: 'meshNames', meshNames: [] },
                meshNames: [],
                colorFrom: '#1677ff',
                colorTo: '#ff3b30',
                speed: 1.2,
                intensity: 1,
                opacity: 0.72,
                duration: 0
            },
            sweep: {
                enabled: false,
                target: { mode: 'all' },
                meshNames: [],
                mode: 'linear',
                direction: 'x+',
                color: '#93c5fd',
                speed: 0.45,
                width: 0.12,
                intensity: 1.8,
                opacityBoost: 0.28,
                duration: 0
            },
            render: {
                side: 'double',
                blending: 'normal',
                depthTest: true,
                depthWrite: false
            }
        },
        configSchema: [
            {
                key: 'modelLoaderId',
                label: '绑定模型',
                type: 'select',
                default: '',
                options: [],
                description: '选择要应用效果的 ModelLoader'
            },
            {
                key: 'enabled',
                label: '启用效果',
                type: 'boolean',
                default: true
            },
            {
                key: 'applyOnLoad',
                label: '模型加载后自动应用',
                type: 'boolean',
                default: true
            },
            {
                key: 'base.color',
                label: '整体透明颜色',
                type: 'color',
                default: '#2f86ff'
            },
            {
                key: 'base.opacity',
                label: '整体透明度',
                type: 'number',
                default: 0.28,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'highlight.enabled',
                label: '启用 Mesh 高亮',
                type: 'boolean',
                default: false
            },
            {
                key: 'highlight.meshNames',
                label: '高亮 Mesh 列表',
                type: 'json',
                default: [],
                description: '填写 Mesh 名称数组，例如 ["车头", "轮子"]'
            },
            {
                key: 'highlight.colorFrom',
                label: '高亮起始色',
                type: 'color',
                default: '#1677ff'
            },
            {
                key: 'highlight.colorTo',
                label: '高亮结束色',
                type: 'color',
                default: '#ff3b30'
            },
            {
                key: 'highlight.speed',
                label: '高亮速度',
                type: 'number',
                default: 1.2,
                min: 0,
                max: 10,
                step: 0.1
            },
            {
                key: 'highlight.intensity',
                label: '高亮强度',
                type: 'number',
                default: 1,
                min: 0,
                max: 3,
                step: 0.1
            },
            {
                key: 'highlight.duration',
                label: '高亮持续时间（秒）',
                type: 'number',
                default: 0,
                min: 0,
                max: 600,
                step: 0.1,
                description: '0 表示持续生效，非 0 时到期后自动关闭高亮'
            },
            {
                key: 'sweep.enabled',
                label: '启用扫光',
                type: 'boolean',
                default: false
            },
            {
                key: 'sweep.mode',
                label: '扫光模式',
                type: 'select',
                default: 'linear',
                options: [
                    { label: '方向扫光', value: 'linear' },
                    { label: '中心扩散', value: 'radial' }
                ]
            },
            {
                key: 'sweep.direction',
                label: '扫光方向',
                type: 'select',
                default: 'x+',
                options: [
                    { label: 'X 正向', value: 'x+' },
                    { label: 'X 反向', value: 'x-' },
                    { label: 'Y 正向', value: 'y+' },
                    { label: 'Y 反向', value: 'y-' },
                    { label: 'Z 正向', value: 'z+' },
                    { label: 'Z 反向', value: 'z-' },
                    { label: '中心扩散', value: 'centerOut' }
                ]
            },
            {
                key: 'sweep.meshNames',
                label: '扫光 Mesh 列表',
                type: 'json',
                default: [],
                description: '为空时默认作用于全部 Mesh；可填写指定 Mesh 名称数组'
            },
            {
                key: 'sweep.color',
                label: '扫光颜色',
                type: 'color',
                default: '#93c5fd'
            },
            {
                key: 'sweep.speed',
                label: '扫光速度',
                type: 'number',
                default: 0.45,
                min: 0,
                max: 5,
                step: 0.01
            },
            {
                key: 'sweep.width',
                label: '扫光宽度',
                type: 'number',
                default: 0.12,
                min: 0.01,
                max: 1,
                step: 0.01
            },
            {
                key: 'sweep.intensity',
                label: '扫光强度',
                type: 'number',
                default: 1.8,
                min: 0,
                max: 6,
                step: 0.1
            },
            {
                key: 'sweep.duration',
                label: '扫光持续时间（秒）',
                type: 'number',
                default: 0,
                min: 0,
                max: 600,
                step: 0.1,
                description: '0 表示持续生效，非 0 时到期后自动关闭扫光'
            },
            {
                key: 'render.blending',
                label: '混合模式',
                type: 'select',
                default: 'normal',
                options: [
                    { label: 'Normal', value: 'normal' },
                    { label: 'Additive', value: 'additive' }
                ]
            }
        ]
    };
}
