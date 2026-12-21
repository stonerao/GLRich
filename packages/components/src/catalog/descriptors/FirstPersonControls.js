import { walkDefaults, walkMethods } from '../defaults/FirstPersonControls.js';

export function createMetadata() {
    return {
        displayName: '第一人称',
        description: 'WASD + 鼠标视角控制，激活后会自动关闭 Orbit 与其他相机模式',
        icon: '🧍',
        category: 'controls',
        defaultConfig: {
            enabled: true,
            moveSpeed: 5,
            lookSpeed: 0.002,
            runSpeedMultiplier: 2,
            autoPointerLock: true,
            walk: JSON.parse(JSON.stringify(walkDefaults))
        },
        configSchema: [
            { key: 'enabled', label: '启用', type: 'boolean', default: true },
            { key: 'moveSpeed', label: '移动速度', type: 'number', default: 5, min: 0.1, max: 50, step: 0.1 },
            { key: 'lookSpeed', label: '视角速度', type: 'number', default: 0.002, min: 0.0001, max: 0.02, step: 0.0001 },
            { key: 'runSpeedMultiplier', label: '疾跑倍率', type: 'number', default: 2, min: 1, max: 5, step: 0.1 },
            { key: 'autoPointerLock', label: '自动锁定鼠标', type: 'boolean', default: true },
            { key: 'walk.enabled', label: '启用地面准备漫游', type: 'boolean', default: false },
            { key: 'walk.collision.manifestUrl', label: '碰撞清单资源', type: 'text' },
            { key: 'walk.collision.geometryUrl', label: '碰撞二进制资源', type: 'text' },
            { key: 'walk.collision.sourceHash', label: '模型来源SHA256', type: 'text' },
            { key: 'walk.collision.vegetationRef', label: '厂区植被引用', type: 'text' },
            { key: 'walk.collision.includeTrunks', label: '包含厂区树干碰撞', type: 'boolean', default: true },
            { key: 'walk.radius', label: '人体半径（米）', type: 'number', default: 0.35, min: 0.05, max: 2, step: 0.01 },
            { key: 'walk.height', label: '人体高度（米）', type: 'number', default: 1.8, min: 0.2, max: 3, step: 0.01 },
            { key: 'walk.eyeHeight', label: '眼睛高度（米）', type: 'number', default: 1.65, min: 0.1, max: 3, step: 0.01 },
            { key: 'walk.stepHeight', label: '台阶高度（米）', type: 'number', default: 0.3, min: 0, max: 1, step: 0.01 },
            { key: 'walk.maxSlopeDegrees', label: '最大坡度（度）', type: 'number', default: 45, min: 1, max: 89 },
            { key: 'walk.moveSpeed', label: '漫游速度（米/秒）', type: 'number', default: 3.2, min: 0.1, max: 20, step: 0.1 },
            { key: 'walk.runSpeed', label: '疾跑速度（米/秒）', type: 'number', default: 6, min: 0.1, max: 30, step: 0.1 },
            { key: 'walk.lookSpeed', label: '漫游视角速度', type: 'number', default: 0.0014, min: 0.0001, max: 0.02, step: 0.0001 },
            { key: 'walk.gravity', label: '漫游重力', type: 'number', default: 18, min: 0.1, max: 50, step: 0.1 },
            { key: 'walk.maxFallSpeed', label: '最大下落速度', type: 'number', default: 18, min: 0.1, max: 50 },
            { key: 'walk.minimumY', label: '安全回退高度', type: 'number', default: -5, min: -1000, max: 1000 },
            { key: 'walk.fov', label: '漫游视场角', type: 'number', default: 65, min: 1, max: 120 },
            { key: 'walk.near', label: '漫游近裁面', type: 'number', default: 0.1, min: 0.001, max: 5, step: 0.01 },
            { key: 'walk.debugLayer', label: '碰撞白模图层', type: 'number', default: 2, min: 0, max: 31, step: 1 },
            { key: 'walk.pointerLockTimeoutMs', label: '鼠标锁定超时（毫秒）', type: 'number', default: 5000, min: 100, max: 30000 },
            { key: 'walk.fixedStep', label: '固定物理步长（秒）', type: 'number', default: 1 / 60, min: 0.001, max: 0.1, step: 0.001 },
            { key: 'walk.maxFrameDelta', label: '单帧物理累计上限（秒）', type: 'number', default: 0.1, min: 0.01, max: 1, step: 0.01 }
        ],
        methods: [
            { name: 'setEnabled', title: '启用开关', description: '启用或禁用第一人称控制' },
            { name: 'activate', title: '激活控制', description: '激活第一人称控制模式' },
            { name: 'deactivate', title: '退出控制', description: '退出第一人称控制模式' },
            { name: 'lockPointer', title: '锁定鼠标', description: '请求锁定鼠标指针' },
            { name: 'unlockPointer', title: '解锁鼠标', description: '释放鼠标指针锁定' },
            ...walkMethods
        ],
        events: ['activate', 'deactivate', 'setEnabled', 'lockPointer', 'unlockPointer', 'active-change', 'pointerlock', 'pointerlockerror', 'walkStateChanged'],
        eventDefinitions: [
            { name: 'walkStateChanged', title: '漫游阶段与真实鼠标锁定状态' },
            { name: 'active-change', title: '控制启用状态' }, { name: 'pointerlock', title: '鼠标锁定变化' },
            { name: 'pointerlockerror', title: '鼠标锁定失败' }, { name: 'collision', title: '碰撞' },
            { name: 'ground', title: '着地变化' }, { name: 'jump', title: '跳跃' }
        ]
    };
}
