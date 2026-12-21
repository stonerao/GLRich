export const createDefaultConfig = () => ({
    // 目标网格或几何体
    mesh: null,
    geometry: null,

    // BVH 构建选项
    bvhOptions: {
        strategy: 'SAH', // 'CENTER' | 'AVERAGE' | 'SAH'
        maxDepth: 40, // 最大深度
        maxLeafTris: 10, // 叶节点最大三角形数
        verbose: false, // 打印警告
        setBoundingBox: true // 设置包围盒
    },

    // 是否异步生成（使用 WebWorker）
    async: false,

    // 是否自动更新（当几何体变化时）
    autoUpdate: false,

    // 是否启用可视化辅助器
    showHelper: false,
    helperOptions: {
        depth: 10, // 显示深度
        color: 0x00ff88, // 颜色
        opacity: 0.3, // 透明度
        displayEdges: true // 显示边缘
    }
});

export function createMetadata() {
    return {
    "displayName": "网格 BVH 空间查询",
    "description": "对目标 Mesh/BufferGeometry 的三角面建立 BVH，查询输入需使用目标几何局部坐标，或提供转换矩阵；不是实体内外判定。需真实 Three 对象，不能把普通 JSON 当作 Ray/Vector3。async 当前回退同步构建，autoUpdate 未自动接线，顶点变化后需 refit/rebuild。",
    "icon": "📦",
    "category": "spatial",
    "methods": [
        {
            "name": "raycast",
            "description": "THREE.Ray 使用几何局部坐标；THREE.Raycaster 场景遍历调用会被忽略",
            "params": [
                {
                    "name": "ray",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "options",
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "closestPointToPoint",
            "params": [
                {
                    "name": "point",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "options",
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "closestPointToGeometry",
            "params": [
                {
                    "name": "geometry",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "geometryToBvh",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "options",
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "intersectsSphere",
            "params": [
                {
                    "name": "sphere",
                    "type": "object",
                    "required": true
                }
            ]
        },
        {
            "name": "intersectsBox",
            "description": "boxToBvh 省略时使用单位矩阵",
            "params": [
                {
                    "name": "box",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "boxToBvh",
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "intersectsGeometry",
            "params": [
                {
                    "name": "geometry",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "geometryToBvh",
                    "type": "object",
                    "required": true
                }
            ]
        },
        {
            "name": "distanceToPoint",
            "params": [
                {
                    "name": "point",
                    "type": "object",
                    "required": true
                }
            ]
        },
        {
            "name": "distanceToGeometry",
            "params": [
                {
                    "name": "geometry",
                    "type": "object",
                    "required": true
                },
                {
                    "name": "geometryToBvh",
                    "type": "object",
                    "required": true
                }
            ]
        },
        {
            "name": "refit",
            "params": [
                {
                    "name": "nodeIndices",
                    "type": "array",
                    "required": false
                }
            ]
        },
        {
            "name": "rebuild",
            "params": [
                {
                    "name": "options",
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "getStats",
            "params": []
        },
        {
            "name": "toggleHelper",
            "params": [
                {
                    "name": "visible",
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "updateHelper",
            "params": [
                {
                    "name": "options",
                    "type": "object",
                    "required": false
                }
            ]
        }
    ],
    "eventDefinitions": [
        {
            "name": "bvhGenerated"
        },
        {
            "name": "bvhRefitted"
        },
        {
            "name": "queryComplete"
        },
        {
            "name": "error"
        }
    ],
    "defaultConfig": createDefaultConfig()
};
}

