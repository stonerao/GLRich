export const createDefaultConfig = () => ({
    // Transform 属性
    position: [0, 0, 0],
    rotation: [-Math.PI / 2, 0, 0], // 默认水平放置
    scale: [1, 1, 1],

    // 几何体配置
    geometryType: 'plane', // 'plane' | 'model'
    geometryWidth: 10000,
    geometryHeight: 10000,
    modelPath: null, // 模型文件路径
    geometryName: null, // 从模型中提取的几何体名称

    // Water 材质配置
    textureWidth: 512,
    textureHeight: 512,
    waterNormalsUrl: '', // 水面法线贴图
    waterColor: '#001e0f', // 水面颜色
    sunColor: '#ffffff', // 太阳光颜色
    sunDirection: [0, 1, 0], // 太阳光方向
    distortionScale: 3.7, // 扭曲强度
    size: 1.0, // 波浪大小
    alpha: 1.0, // 透明度
    time: 0, // 时间（用于动画）
    waterSpeed: 1.0 // 水面动画速度
});

const vectorParameters = () => ['x', 'y', 'z'].map((name) => ({ name, type: 'number', required: true }));

export function createMetadata() {
    return {
        displayName: 'Water 海面',
        description: '基于 Three Water 的平面反射与法线扰动，需要 WebGL 渲染及宿主提供法线贴图。支持平面或 GLTF 模型网格；找不到 geometryName 时使用首个 Mesh，默认变换会取模型局部变换。加载新几何不自动替换已存在的 Water；updateConfig 不重建几何或重载纹理。',
        icon: '🌊', category: 'effects', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'updatePosition', params: vectorParameters() },
            { name: 'setPosition', params: [{ name: 'position', type: 'object', required: true }] },
            { name: 'updateRotation', description: 'Euler 弧度', params: vectorParameters() },
            { name: 'setRotation', params: [{ name: 'rotation', type: 'object', required: true }] },
            { name: 'updateScale', params: vectorParameters() },
            { name: 'setScale', params: [{ name: 'scale', type: 'object', required: true }] },
            { name: 'updateSunDirection', params: vectorParameters() },
            { name: 'updateWaterParams', params: [{ name: 'params', type: 'object', required: true }] },
            { name: 'updateConfig', params: [{ name: 'newConfig', type: 'object', required: true }] },
            { name: 'loadGeometryFromModel', params: [{ name: 'modelPath', type: 'string', required: true }, { name: 'geometryName', type: 'string' }] },
            { name: 'getWater', params: [] },
            { name: 'getGeometry', params: [] }
        ],
        eventDefinitions: ['loaded', 'error', 'geometryLoaded', 'waterCreated', 'positionUpdated', 'rotationUpdated', 'scaleUpdated', 'waterParamsUpdated', 'sunDirectionUpdated'].map((name) => ({ name }))
    };
}

