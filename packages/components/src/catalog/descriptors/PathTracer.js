export const createDefaultConfig = () => ({
    // 渲染设置
    enable: true, // 启用路径追踪
    pause: false, // 暂停渲染
    samples: 100, // 目标采样数
    minSamples: 3, // 最小采样数
    tiles: 3, // 分块渲染 (tiles x tiles)
    resolutionScale: 1.0, // 分辨率缩放 (0.1 - 1.0)

    // 场景设置
    model: null, // 要渲染的模型 (THREE.Object3D)
    environment: null, // 环境贴图 (THREE.Texture)
    background: null, // 背景 (THREE.Texture 或 THREE.Color)

    // 环境贴图设置
    envMapIntensity: 1.0, // 环境贴图强度
    envMapBlur: 0.0, // 环境贴图模糊度 (0-1)

    // 材质调整
    adjustMaterials: true, // 自动调整材质
    materialConfig: {
        roughnessScale: 0.25, // 粗糙度缩放
        enableTransmission: true, // 启用透射效果
        transmissionIOR: 1.4 // 透射折射率
    },

    // 地板设置
    floor: {
        enabled: false, // 启用地板
        size: 2500, // 地板大小
        roughness: 0.15, // 粗糙度
        metalness: 0.9, // 金属度
        color: '#ffffff', // 颜色
        generateTexture: true // 生成径向渐变纹理
    },

    // 渲染质量
    filterGlossyFactor: 1, // 光泽过滤因子

    // 色调映射
    toneMapping: true, // 启用色调映射
    toneMappingType: 'ACESFilmic', // 色调映射类型

    // 透明背景
    transparentBackground: false,

    // 自动开始
    autoStart: true,

    // 进度回调
    onProgress: null, // (progress) => {}
    onComplete: null // () => {}
});

export function createMetadata() {
    return {
    "displayName": "GPU 路径追踪",
    "description": "需要真实 Object3D/WebGLRenderer，并独占场景渲染；停止或暂停仅停止采样，销毁才尝试恢复原渲染入口。目标 samples 用于完成通知，不自动停止。adjustMaterials 会原地修改模型材质并可能释放旧材质，使用自有模型或关闭该选项。environment/envMapIntensity/envMapBlur 尚未在本组件接线；download 是浏览器画布截图，不是离线渲染服务。",
    "icon": "✨",
    "category": "effects",
    "methods": [
        {
            "name": "start",
            "params": []
        },
        {
            "name": "pause",
            "params": []
        },
        {
            "name": "resume",
            "params": []
        },
        {
            "name": "stop",
            "params": []
        },
        {
            "name": "reset",
            "params": []
        },
        {
            "name": "updateScene",
            "params": []
        },
        {
            "name": "updateCamera",
            "params": []
        },
        {
            "name": "updateMaterials",
            "params": []
        },
        {
            "name": "updateEnvironment",
            "params": []
        },
        {
            "name": "getSamples",
            "params": []
        },
        {
            "name": "getStatus",
            "params": []
        },
        {
            "name": "setResolutionScale",
            "params": [
                {
                    "name": "scale",
                    "type": "number",
                    "required": true,
                    "description": "限制到 0.1—1"
                }
            ]
        },
        {
            "name": "setTiles",
            "params": [
                {
                    "name": "tiles",
                    "type": "number",
                    "required": true,
                    "description": "应为整数，限制到 1—6"
                }
            ]
        },
        {
            "name": "download",
            "description": "下载当前浏览器画布，不会等待采样完成",
            "params": [
                {
                    "name": "filename",
                    "type": "string",
                    "default": "pathtraced-render.png"
                }
            ]
        }
    ],
    "eventDefinitions": [
        {
            "name": "mounted"
        },
        {
            "name": "sceneUpdated"
        },
        {
            "name": "cameraChanged"
        },
        {
            "name": "start"
        },
        {
            "name": "pause"
        },
        {
            "name": "resume"
        },
        {
            "name": "stop"
        },
        {
            "name": "reset"
        },
        {
            "name": "cameraUpdated"
        },
        {
            "name": "materialsUpdated"
        },
        {
            "name": "environmentUpdated"
        },
        {
            "name": "progress"
        },
        {
            "name": "complete"
        },
        {
            "name": "download"
        }
    ],
    defaultConfig: createDefaultConfig()
};
}

