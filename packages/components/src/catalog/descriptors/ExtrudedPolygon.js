export function createMetadata() {
    return {
        displayName: '拉伸多边形',
        description: '根据平面轮廓点生成垂直拉伸的业务体块，适合房间、区域和异形楼板',
        icon: '▱',
        category: 'modeling',
        defaultConfig: {
            points: [[-2, -2], [2, -2], [2, 2], [-2, 2]],
            height: 3,
            side: {
                textureUrl: null,
                textureRepeat: [1, 1],
                useGradient: false,
                bottomColor: '#7f8ea3',
                topColor: '#7f8ea3'
            },
            face: {
                textureUrl: null,
                textureRepeat: [1, 1],
                useGradient: false,
                bottomColor: '#d9e1ea',
                topColor: '#d9e1ea',
                gradientAngle: 0
            },
            material: {
                side: 2,
                transparent: false,
                opacity: 1,
                wireframe: false
            },
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
        },
        configSchema: [
            {
                key: 'points',
                label: '轮廓点(points2d)',
                type: 'points2d',
                default: [[-2, -2], [2, -2], [2, 2], [-2, 2]],
                description: '每行一个点，格式 x,z；至少 3 个点'
            },
            { key: 'height', label: '拉伸高度', type: 'number', default: 3, min: 0.01, max: 200, step: 0.1 },
            { key: 'side.bottomColor', label: '侧面颜色', type: 'color', default: '#7f8ea3' },
            { key: 'face.bottomColor', label: '顶面颜色', type: 'color', default: '#d9e1ea' },
            { key: 'material.transparent', label: '透明', type: 'boolean', default: false },
            { key: 'material.opacity', label: '透明度', type: 'number', default: 1, min: 0, max: 1, step: 0.01 },
            { key: 'material.wireframe', label: '线框', type: 'boolean', default: false }
        ]
    };
}
