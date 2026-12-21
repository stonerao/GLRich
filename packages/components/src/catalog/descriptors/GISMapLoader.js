import { catalogDefaultConfig } from '../defaults/GISMapLoader.js';

export function createMetadata() {
    return {
        displayName: '天地图 GIS 地图',
        description: '加载天地图影像、注记、境界和三维地形，复用 3D Tiles LOD 与瓦片缓存能力',
        icon: 'map',
        category: 'loaders',
        defaultConfig: catalogDefaultConfig,
        methods: [
            { name: 'reload', title: '重新加载', description: '重新加载天地图地图与地形瓦片' },
            { name: 'focusMap', title: '聚焦地图', description: '将相机移动到当前地图包围范围' },
            { name: 'getBounds', title: '获取包围盒', description: '返回当前地图对象的世界包围盒' },
            { name: 'getStats', title: '获取加载状态', description: '返回地图、LOD、缓存和覆盖层状态' },
            { name: 'lngLatToWorld', title: '经纬度转世界坐标', description: '将 lng/lat/height 转为三维世界坐标' },
            { name: 'worldToLngLat', title: '世界坐标转经纬度', description: '将三维世界坐标转为 lng/lat/height' }
        ],
        configSchema: [
            {
                key: 'terrain.enabled',
                label: '启用三维地形',
                type: 'boolean',
                default: true,
                description: '开启后使用天地图 swdx 三维地形服务，投影强制使用 c 经纬度'
            },
            {
                key: 'terrain.mode',
                label: '地形范围',
                type: 'select',
                default: 'local',
                options: [
                    { label: '局部地形', value: 'local' },
                    { label: '全球椭球', value: 'global' }
                ],
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.center.lng',
                label: '初始经度',
                type: 'number',
                control: 'input',
                default: 104.10511827,
                min: -180,
                max: 180,
                step: 0.000001,
                description: 'GIS 地图加载时聚焦的中心点经度'
            },
            {
                key: 'terrain.center.lat',
                label: '初始纬度',
                type: 'number',
                control: 'input',
                default: 30.50591469,
                min: -90,
                max: 90,
                step: 0.000001,
                description: 'GIS 地图加载时聚焦的中心点纬度'
            },
            {
                key: 'terrain.center.height',
                label: '中心高度',
                type: 'number',
                default: 0,
                min: -10000,
                max: 10000,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.radius',
                label: '展示范围(m)',
                type: 'number',
                control: 'input',
                default: 4000,
                min: 100,
                max: 100000,
                step: 100,
                description: '以初始经纬度为中心加载的局部地形半径'
            },
            {
                key: 'terrain.rootLevel',
                label: '局部起始层级',
                type: 'number',
                default: 13,
                min: 0,
                max: 24,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.maxLevel',
                label: '局部最大层级',
                type: 'number',
                default: 16,
                min: 1,
                max: 25,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.url',
                label: '地形代理地址',
                type: 'text',
                default: '/api/map/tianditu/terrain/',
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.topLevel',
                label: '地形起始层级',
                type: 'number',
                default: 5,
                min: 0,
                max: 24,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.bottomLevel',
                label: '地形最大层级',
                type: 'number',
                default: 16,
                min: 1,
                max: 25,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.meshSize',
                label: '地形网格精度',
                type: 'number',
                default: 64,
                min: 16,
                max: 150,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.dataMaxLevel',
                label: '高程最大层级',
                type: 'number',
                default: 11,
                min: 1,
                max: 24,
                step: 1,
                hiddenInBasicPanel: true,
                description: '天地图 swdx 高程默认使用到内部 11 级，对应服务 l=12；更高影像层级会采样父高程瓦片'
            },
            {
                key: 'terrain.dataType',
                label: '高程数据格式',
                type: 'select',
                default: 'auto',
                options: [
                    { label: '自动识别', value: 'auto' },
                    { label: 'uint16', value: 'uint16' },
                    { label: 'int16', value: 'int16' },
                    { label: 'float32', value: 'float32' }
                ],
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.heightScale',
                label: '高程缩放',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 20,
                step: 0.1,
                hiddenInBasicPanel: true
            },
            {
                key: 'terrain.skirtHeight',
                label: '瓦片裙边高度',
                type: 'number',
                default: 60,
                min: 0,
                max: 1000,
                step: 1,
                hiddenInBasicPanel: true
            },
            {
                key: 'projection',
                label: '地图投影',
                type: 'select',
                default: 'c',
                options: [
                    { label: '经纬度投影(c)', value: 'c' },
                    { label: '球面墨卡托(w)', value: 'w' }
                ],
                description: '启用三维地形时固定使用经纬度投影'
            },
            {
                key: 'surface.shape',
                label: '地图形态',
                type: 'select',
                default: 'ellipsoid',
                options: [
                    { label: '地球椭球', value: 'ellipsoid' },
                    { label: '平面地图', value: 'planar' }
                ],
                description: '仅在关闭三维地形时生效'
            },
            {
                key: 'baseLayer.type',
                label: '底图类型',
                type: 'select',
                default: 'img',
                options: [
                    { label: '影像底图', value: 'img' },
                    { label: '矢量底图', value: 'vec' },
                    { label: '地形晕渲', value: 'ter' }
                ]
            },
            {
                key: 'baseLayer.enabled',
                label: '显示底图',
                type: 'boolean',
                default: true
            },
            {
                key: 'labelLayer.enabled',
                label: '显示注记',
                type: 'boolean',
                default: true
            },
            {
                key: 'labelLayer.type',
                label: '注记类型',
                type: 'select',
                default: 'cia',
                options: [
                    { label: '影像注记', value: 'cia' },
                    { label: '矢量注记', value: 'cva' },
                    { label: '地形注记', value: 'cta' }
                ]
            },
            {
                key: 'boundaryLayer.enabled',
                label: '显示境界',
                type: 'boolean',
                default: false
            },
            {
                key: 'errorTarget',
                label: 'LOD 误差',
                type: 'number',
                default: 8,
                min: 1,
                max: 128,
                step: 1
            },
            {
                key: 'maxDepth',
                label: '最大层级',
                type: 'number',
                default: 0,
                min: 0,
                max: 64,
                step: 1,
                description: '0 表示不限制'
            },
            {
                key: 'maxTilesProcessed',
                label: '每帧处理瓦片',
                type: 'number',
                default: 80,
                min: 20,
                max: 1000,
                step: 10,
                hiddenInBasicPanel: true
            },
            {
                key: 'downloadMaxJobs',
                label: '下载并发',
                type: 'number',
                default: 6,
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
                key: 'cache.maxBytesSize',
                label: '最大缓存 MB',
                type: 'number',
                default: 384,
                min: 64,
                max: 8192,
                step: 64,
                hiddenInBasicPanel: true
            },
            {
                key: 'overlay.enableTileSplitting',
                label: '图层瓦片切分',
                type: 'boolean',
                default: true,
                hiddenInBasicPanel: true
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
                key: 'focusOnLoad',
                label: '加载后聚焦',
                type: 'boolean',
                default: true
            },
            {
                key: 'autoAdjustCameraRange',
                label: '自动扩展相机范围',
                type: 'boolean',
                default: true,
                hiddenInBasicPanel: true
            },
            {
                key: 'autoFocusWhenCameraInside',
                label: '相机在地图内时自动聚焦',
                type: 'boolean',
                default: true,
                hiddenInBasicPanel: true
            },
            {
                key: 'interaction.enabled',
                label: '启用拾取',
                type: 'boolean',
                default: false,
                hiddenInBasicPanel: true
            }
        ]
    };
}
