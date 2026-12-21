export const defaultConfig = {
    enabled: true, factoryModelRef: '', treeUrl: '', treeFormat: 'glb', renderLayer: 0, interactive: true,
    treeHeight: 16, distribution: 'generated', instances: [], hiddenIds: [],
    generation: {
        seed: 3217, grassPattern: '草|绿地', maskResolution: 1536, clearance: 8,
        margin: 20, spacing: 30, jitter: 25, plantBounds: [-100, 100, -100, 100],
        plantDensity: 0.045, outerDensity: 0.4, outerVariation: 0.34,
        scale: [0.85, 1.75], tint: [0.88, 1.08],
        forestBounds: [-500, 500, -500, 500], forestSpacing: 42, forestJitter: 30,
        forestDensity: 0.48, forestVariation: 0.3, forestScale: [1.4, 2.2],
        exclusions: []
    },
    lod: { chunkSize: 2048, nearDistance: 320, nearLimit: 12, updateDistance: 25 },
    atlas: { mode: 'bake', url: '', tileSize: 512, samples: 2, colorSpace: 'linear' },
    shadow: { enabled: true, opacity: 0.22, color: '#142418', offset: [-2, 0.1, -1], scale: 1.05, castShadow: false, receiveShadow: false },
    terrain: { enabled: false, grassMesh: '', width: 10000, depth: 10000, segments: 100, baseY: -4, flatX: 1750, flatZ: 1450, riseDistance: 1100 }
};
export const methodDefinitions = [
    { name: 'setInstances', title: '保存逐树分布', params: [{ name: 'instances', type: 'array', required: true }] },
    { name: 'getInstances', title: '查询逐树分布', params: [{ name: 'query', type: 'object' }] },
    { name: 'getInstance', title: '查询单树', params: [{ name: 'id', type: 'string', required: true }] },
    { name: 'setInstanceVisible', title: '设置单树显隐', params: [{ name: 'id', type: 'string', required: true }, { name: 'visible', type: 'boolean', required: true }] },
    { name: 'setInstancesVisible', title: '批量设置显隐', params: [{ name: 'ids', type: 'array', required: true }, { name: 'visible', type: 'boolean', required: true }] },
    { name: 'resetVisibility', title: '恢复所有树木' },
    { name: 'getBounds', title: '读取树木或整体范围', params: [{ name: 'id', type: 'string' }] },
    { name: 'getStatus', title: '读取植被加载及 LOD 状态' },
    { name: 'reload', title: '重建植被' }
];
export const eventDefinitions = [
    { name: 'ready', title: '植被就绪' }, { name: 'loadError', title: '资源或生成失败' },
    { name: 'instanceSelected', title: '树木选中' }, { name: 'visibilityChange', title: '逐树显隐变化' }
];
export function createDefaultConfig() { return JSON.parse(JSON.stringify(defaultConfig)); }
