export const surfaceEventDefinitions = [
    { name: 'surfaceProfileApplied', title: '工业表面材质就绪' },
    { name: 'bakedLightingApplied', title: '烘焙贴图应用完成' },
    { name: 'bakedLightingRemoved', title: '烘焙贴图移除' },
    { name: 'bakedLightingError', title: '烘焙贴图应用失败' }
];

export const aluminaSurfaceDefaults = {
    "surfaceProfiles": [
        {
            "match": "草|绿地|山体",
            "color": "#ffffff",
            "roughness": 1,
            "metalness": 0,
            "surface": "grass",
            "bakeTone": {
                "scale": 2.3,
                "saturation": 0.1,
                "strength": 0.85
            },
            "ground": true
        },
        {
            "match": "路面",
            "color": "#92979a",
            "roughness": 0.94,
            "metalness": 0,
            "surface": "asphalt",
            "bakeTone": {
                "saturation": 0.12
            },
            "ground": true
        },
        {
            "match": "铺地|人行道|地面|地坪|路牙|水泥",
            "color": "#efefea",
            "roughness": 0.88,
            "metalness": 0,
            "surface": "concrete",
            "bakeTone": {
                "saturation": 0.12
            },
            "ground": true
        },
        {
            "match": "^水(?:\\.|$)",
            "color": "#edf6fa",
            "roughness": 0.28,
            "metalness": 0,
            "envMapIntensity": 0.55,
            "ground": true
        },
        {
            "match": "玻璃|窗",
            "color": "#d9e9ef",
            "roughness": 0.2,
            "metalness": 0,
            "envMapIntensity": 0.75
        },
        {
            "match": "银色|金属|^钢$|旗杆",
            "color": "#f2f4f5",
            "roughness": 0.36,
            "metalness": 0.78,
            "envMapIntensity": 1
        },
        {
            "match": "铁皮|屋顶|管子|罐子|铁柱|铁门|卷帘|栏杆",
            "color": "#ffffff",
            "roughness": 0.52,
            "metalness": 0
        }
    ],
    "defaultSurface": {
        "color": "#ffffff",
        "roughness": 0.78,
        "metalness": 0
    },
    "whiteBuildingNames": [],
    "whiteBuildingSurfaces": [
        {
            "match": "^(白色墙面(?:颗粒)?|厂房墙面白|白色面砖(?:11)?)(?:\\.\\d+)?$",
            "color": "#b8b8b8",
            "roughness": 0.92,
            "metalness": 0,
            "bakeTone": {
                "saturation": 0.08,
                "strength": 0.88
            },
            "envMapIntensity": 0.18
        },
        {
            "match": "^(屋顶白色[12]?|白色铁皮)(?:\\.\\d+)?$",
            "color": "#b8b8b8",
            "roughness": 0.88,
            "metalness": 0,
            "bakeTone": {
                "saturation": 0.08,
                "strength": 0.88
            },
            "envMapIntensity": 0.18
        }
    ]
};

export function createSurfaceProfileConfig() { return { enabled: false, preset: 'alumina', grassTextures: { color: '', normal: '', roughness: '' }, rules: null, whiteBuildingNames: null, whiteBuildingSurfaces: null }; }
