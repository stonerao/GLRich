export function createMetadata() {
    return {
        displayName: '3D Tiles 地图',
        description: '加载 3D Tiles / 倾斜摄影 / 点云等 GIS 三维瓦片数据，内置视锥裁剪、屏幕空间误差 LOD 和缓存队列控制',
        icon: '🗺️',
        category: 'loaders',
        defaultConfig: {
            url: '',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: 1,
            errorTarget: 32,
            maxDepth: 0,
            maxTilesProcessed: 120,
            displayActiveTiles: false,
            autoDisableRendererCulling: true,
            optimizedLoadStrategy: false,
            loadSiblings: false,
            downloadMaxJobs: 8,
            parseMaxJobs: 2,
            cache: {
                minSize: 80,
                maxSize: 300,
                maxBytesSize: 256
            },
            fetchOptions: {
                mode: 'cors',
                credentials: 'same-origin',
                headers: {}
            },
            authorization: '',
            dracoDecoderPath: '/draco/',
            centerOnLoad: false,
            focusOnLoad: false,
            castShadow: false,
            receiveShadow: false,
            interaction: {
                enabled: false
            }
        },
        methods: [
            { name: 'reload', title: '重新加载', description: '重新加载 3D Tiles 数据源' },
            { name: 'centerTileset', title: '居中瓦片集', description: '把瓦片集包围球中心平移到组件原点' },
            { name: 'focusTileset', title: '聚焦瓦片集', description: '将相机聚焦到当前瓦片集包围范围' },
            { name: 'getBounds', title: '获取包围盒', description: '返回当前已加载瓦片内容的世界包围盒' },
            { name: 'getStats', title: '获取加载状态', description: '返回加载、LOD、缓存和包围盒状态摘要' }
        ],
        configSchema: [
            {
                key: 'url',
                label: 'Tileset URL',
                type: 'text',
                required: true,
                placeholder: '',
                description: '3D Tiles 根 tileset.json 地址；当前项目已内置 3DTilesRendererJS 示例数据'
            },
            {
                key: 'position',
                label: '位置',
                type: 'vector3',
                default: [0, 0, 0]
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
                min: 0.000001,
                max: 100000,
                step: 0.01
            },
            {
                key: 'errorTarget',
                label: 'LOD 误差',
                type: 'number',
                default: 32,
                min: 1,
                max: 128,
                step: 1,
                description: '屏幕空间误差阈值，数值越小加载越精细、开销越高'
            },
            {
                key: 'maxDepth',
                label: '最大层级',
                type: 'number',
                default: 0,
                min: 0,
                max: 64,
                step: 1,
                description: '0 表示不限制层级'
            },
            {
                key: 'maxTilesProcessed',
                label: '每帧处理瓦片',
                type: 'number',
                default: 120,
                min: 20,
                max: 1000,
                step: 10,
                hiddenInBasicPanel: true
            },
            {
                key: 'downloadMaxJobs',
                label: '下载并发',
                type: 'number',
                default: 8,
                min: 1,
                max: 32,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'parseMaxJobs',
                label: '解析并发',
                type: 'number',
                default: 2,
                min: 1,
                max: 8,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'cache.maxSize',
                label: '最大缓存瓦片',
                type: 'number',
                default: 300,
                min: 50,
                max: 2000,
                step: 25,
                hiddenInBasicPanel: true
            },
            {
                key: 'cache.maxBytesSize',
                label: '最大缓存 MB',
                type: 'number',
                default: 256,
                min: 64,
                max: 8192,
                step: 64,
                hiddenInBasicPanel: true
            },
            {
                key: 'optimizedLoadStrategy',
                label: '优化加载策略',
                type: 'boolean',
                default: false,
                hiddenInBasicPanel: true
            },
            {
                key: 'loadSiblings',
                label: '加载兄弟瓦片',
                type: 'boolean',
                default: false,
                hiddenInBasicPanel: true
            },
            {
                key: 'displayActiveTiles',
                label: '显示活动瓦片',
                type: 'boolean',
                default: false,
                hiddenInBasicPanel: true
            },
            {
                key: 'autoDisableRendererCulling',
                label: '禁用对象级裁剪',
                type: 'boolean',
                default: true,
                description: '3D Tiles 内部已做裁剪，默认关闭 Three 对象级 frustum culling'
            },
            {
                key: 'centerOnLoad',
                label: '加载后居中',
                type: 'boolean',
                default: false
            },
            {
                key: 'focusOnLoad',
                label: '加载后聚焦',
                type: 'boolean',
                default: false
            },
            {
                key: 'dracoDecoderPath',
                label: 'Draco 解码路径',
                type: 'text',
                default: '/draco/',
                hiddenInBasicPanel: true
            },
            {
                key: 'authorization',
                label: 'Authorization',
                type: 'text',
                placeholder: 'Bearer token',
                hiddenInBasicPanel: true
            },
            {
                key: 'fetchOptions',
                label: 'Fetch Options',
                type: 'json',
                default: { mode: 'cors', credentials: 'same-origin', headers: {} },
                hiddenInBasicPanel: true
            },
            {
                key: 'interaction.enabled',
                label: '启用拾取',
                type: 'boolean',
                default: false,
                description: '开启后可点击瓦片，但鼠标移动会参与 raycast，近景大数据量场景会增加卡顿'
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
            }
        ]
    };
}
