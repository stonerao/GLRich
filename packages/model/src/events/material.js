export const EVENT_MATERIAL_PROPERTIES = Object.freeze({
    color: Object.freeze({
        label: '基础颜色',
        type: 'color',
        defaultValue: '#ffffff'
    }),
    opacity: Object.freeze({
        label: '透明度',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0.5
    }),
    transparent: Object.freeze({
        label: '启用透明',
        type: 'boolean',
        defaultValue: true
    }),
    metalness: Object.freeze({
        label: '金属度',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0
    }),
    roughness: Object.freeze({
        label: '粗糙度',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0.5
    }),
    emissive: Object.freeze({
        label: '自发光颜色',
        type: 'color',
        defaultValue: '#000000'
    }),
    emissiveIntensity: Object.freeze({
        label: '自发光强度',
        type: 'number',
        min: 0,
        max: 10,
        step: 0.1,
        defaultValue: 1
    }),
    wireframe: Object.freeze({
        label: '线框模式',
        type: 'boolean',
        defaultValue: false
    }),
    side: Object.freeze({
        label: '渲染面',
        type: 'select',
        defaultValue: 'FrontSide',
        options: Object.freeze([
            Object.freeze({ label: '正面 (FrontSide)', value: 'FrontSide' }),
            Object.freeze({ label: '背面 (BackSide)', value: 'BackSide' }),
            Object.freeze({ label: '双面 (DoubleSide)', value: 'DoubleSide' })
        ])
    }),
    depthWrite: Object.freeze({
        label: '写入深度',
        type: 'boolean',
        defaultValue: true
    }),
    depthTest: Object.freeze({
        label: '深度测试',
        type: 'boolean',
        defaultValue: true
    }),
    alphaTest: Object.freeze({
        label: 'Alpha 阈值',
        type: 'number',
        min: 0,
        max: 1,
        step: 0.01,
        defaultValue: 0
    }),
    envMapIntensity: Object.freeze({
        label: '环境贴图强度',
        type: 'number',
        min: 0,
        max: 10,
        step: 0.1,
        defaultValue: 1
    }),
    lightMapIntensity: Object.freeze({
        label: '烘焙光照强度',
        type: 'number',
        min: 0,
        max: 10,
        step: 0.1,
        defaultValue: 1
    })
});

