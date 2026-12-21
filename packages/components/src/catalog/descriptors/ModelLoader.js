import { createSurfaceProfileConfig, surfaceEventDefinitions } from '../defaults/ModelLoaderSurfaces.js';

export function createMetadata() {
    return {
        displayName: '模型加载器',
        description: '加载 GLTF/GLB/FBX 格式的 3D 模型，支持动画和交互',
        icon: '🎨',
        category: 'loaders',
        eventDefinitions: surfaceEventDefinitions,
        defaultConfig: {
            url: '',
            scale: 1,
            sizeMode: 'scale',
            targetSize: 1,
            anchorMode: 'origin',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            castShadow: false,
            receiveShadow: false,
            animations: true,
            replaceMaterial: '',
            surfaceEffects: [],
            surfaceProfile: createSurfaceProfileConfig(),
            colliderOnly: false,
            autoPlayAnimation: false,
            interactiveMeshes: false,
            eventInteractiveMeshes: false,
            performanceMode: false,
            bakedLighting: {
                enabled: false,
                textureMapping: {},
                mode: 'bake',
                intensity: 3.5,
                exponent: 1,
                tone: { scale: 2.25, saturation: 0.12, strength: 0.86 },
                colorSpace: 'srgb',
                autoApply: true,
                disableInEditor: false,
                channel: 1,
                flipY: false,
                IndependentMaterial: true
            },
            largeScene: {
                enabled: false,
                organization: {
                    zone: '',
                    floor: '',
                    chunk: ''
                },
                distanceCulling: {
                    enabled: false,
                    maxVisibleDistance: 800
                },
                lod: {
                    enabled: false,
                    midDistance: 280,
                    farDistance: 560,
                    mediumMeshRatio: 0.015,
                    lowMeshRatio: 0.04,
                    preserveInteractiveMeshes: true
                },
                streaming: {
                    enabled: false
                },
                thresholds: {
                    trianglesWarning: 250000,
                    meshesWarning: 300
                }
            }
        },
        configSchema: [
            { key: 'surfaceProfile', label: '工业表面策略', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true, description: '默认关闭；按网格和材质匹配草地、道路、墙体、玻璃、金属和围栏' },
            { key: 'surfaceEffects', label: '地表效果', type: 'json', default: [] },
            {
                key: 'replaceMaterial', label: '材质模式', type: 'select', default: '',
                options: [{ label: '保留模型材质', value: '' }, { label: '原版烘焙材质', value: 'MeshBasicMaterial' }]
            },
            { key: 'colliderOnly', label: '仅用作碰撞模型', type: 'boolean', default: false },
            {
                key: 'url',
                label: '模型 URL',
                type: 'asset',
                category: 'model',
                required: true,
                placeholder: '/models/example.glb',
                description: '支持 GLTF、GLB、FBX 格式，可从资源库选择'
            },
            {
                key: 'position',
                label: '位置',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'anchorMode', label: '摆放锚点', type: 'select', default: 'origin',
                options: [{ label: '模型原点', value: 'origin' }, { label: '底部中心', value: 'ground-center' }]
            },
            {
                key: 'rotation',
                label: '旋转',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'scale',
                label: '缩放',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 10,
                step: 0.1
            },
            {
                key: 'castShadow',
                label: '投射阴影',
                type: 'boolean',
                default: false
            },
            {
                key: 'receiveShadow',
                label: '接收阴影',
                type: 'boolean',
                default: false
            },
            {
                key: 'animations',
                label: '启用动画',
                type: 'boolean',
                default: true,
                description: '是否加载模型动画'
            },
            {
                key: 'autoPlayAnimation',
                label: '自动播放动画',
                type: 'boolean',
                default: false,
                description: '加载完成后自动播放第一个动画'
            },
            {
                key: 'interactiveMeshes',
                label: '交互模式',
                type: 'select',
                default: false,
                options: [
                    { label: '禁用', value: false },
                    { label: '全部启用', value: '*' },
                    { label: '指定 Mesh', value: 'custom' }
                ],
                description: '配置哪些 Mesh 可以响应交互事件'
            }
        ],
        methods: [
            { name: 'getMaterialStatus', title: '读取材质加载阶段', description: '返回工业表面与烘焙资源的独立状态' },
            { name: 'getSurfaceProfileConfig', title: '读取完整表面规则', description: '返回当前有效的网格白名单、材质匹配规则和资源引用' },
            {
                name: 'playAnimation',
                title: '播放动画',
                description: '按索引播放模型动画',
                params: [
                    { name: 'index', title: '动画索引', type: 'number', required: false },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            },
            { name: 'pauseAnimation', title: '暂停动画', description: '暂停当前模型动画' },
            { name: 'resumeAnimation', title: '继续动画', description: '继续播放当前模型动画' },
            { name: 'stopAnimation', title: '停止动画', description: '停止当前模型动画' },
            { name: 'getAnimationNames', title: '获取动画列表', description: '返回模型可用动画名称列表' },
            {
                name: 'setMeshVisibility',
                title: '设置网格显隐',
                description: '按网格名称设置显示或隐藏',
                params: [
                    { name: 'meshName', title: '网格名称', type: 'string', required: true },
                    { name: 'visible', title: '是否显示', type: 'boolean', required: true }
                ]
            },
            {
                name: 'hideMeshesExcept',
                title: '隐藏其他物体',
                description: '只显示指定物体，隐藏模型加载器内其余物体',
                params: [
                    {
                        name: 'targets',
                        title: '保留显示的物体',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    }
                ]
            },
            {
                name: 'showOnlyMeshes',
                title: '只显示指定物体',
                description: '只显示指定物体，等同于隐藏其他物体',
                params: [
                    {
                        name: 'targets',
                        title: '保留显示的物体',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    }
                ]
            },
            {
                name: 'setMeshPosition',
                title: '设置物体位置',
                description: '批量设置或增量移动模型内多个物体的位置',
                params: [
                    {
                        name: 'targets',
                        title: '物体(多选)',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    },
                    { name: 'value', title: '位置', type: 'object', required: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { name: 'operation', title: '操作模式', type: 'string', required: false, defaultValue: 'set' }
                ]
            },
            {
                name: 'setMeshRotation',
                title: '设置物体旋转',
                description: '批量设置或增量旋转模型内多个物体，默认角度单位为度',
                params: [
                    {
                        name: 'targets',
                        title: '物体(多选)',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    },
                    { name: 'value', title: '旋转', type: 'object', required: true, defaultValue: { x: 0, y: 0, z: 0 } },
                    { name: 'operation', title: '操作模式', type: 'string', required: false, defaultValue: 'set' },
                    { name: 'unit', title: '角度单位', type: 'string', required: false, defaultValue: 'deg' }
                ]
            },
            {
                name: 'setMeshScale',
                title: '设置物体缩放',
                description: '批量设置、增量或倍乘模型内多个物体的缩放',
                params: [
                    {
                        name: 'targets',
                        title: '物体(多选)',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    },
                    { name: 'value', title: '缩放', type: 'object', required: true, defaultValue: { x: 1, y: 1, z: 1 } },
                    { name: 'operation', title: '操作模式', type: 'string', required: false, defaultValue: 'set' }
                ]
            },
            {
                name: 'setMeshTransform',
                title: '设置物体变换',
                description: '批量设置或增量更新物体的位置、旋转和缩放',
                params: [
                    {
                        name: 'targets',
                        title: '物体(多选)',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    },
                    { name: 'position', title: '位置', type: 'object', required: false },
                    { name: 'rotation', title: '旋转', type: 'object', required: false },
                    { name: 'scale', title: '缩放', type: 'object', required: false },
                    { name: 'operation', title: '操作模式', type: 'string', required: false, defaultValue: 'set' },
                    { name: 'rotationUnit', title: '旋转单位', type: 'string', required: false, defaultValue: 'deg' }
                ]
            },
            {
                name: 'setMeshesMaterial',
                title: '设置物体材质属性',
                description: '批量更新多个物体的材质属性，例如透明度、颜色、金属度和粗糙度',
                params: [
                    {
                        name: 'targets',
                        title: '物体(多选)',
                        type: 'object',
                        required: true,
                        defaultValue: { mode: 'target', meshNames: [], nodePaths: [], includeChildren: true }
                    },
                    {
                        name: 'materialProps',
                        title: '材质属性',
                        type: 'object',
                        required: true,
                        defaultValue: { opacity: 0.5, transparent: true }
                    }
                ]
            }
        ]
    };
}
