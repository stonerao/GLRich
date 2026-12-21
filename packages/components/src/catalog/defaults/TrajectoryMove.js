export const trajectoryDefaultConfig = {
        assetType: 'model',
        modelUrl: '',
        imageUrl: '',

        // 模型自适应大小（仅 assetType=model 生效）
        fitEnabled: true,
        fitSize: 1,
        modelScale: 1,

        points: [],
        speed: 2.0,
        loop: true,
        autoStart: true,

        // 位移/旋转偏移（弧度）
        position: [0, 0, 0],
        rotation: [0, 0, 0],

        // 资源自身缩放
        scale: [1, 1, 1]
    };
