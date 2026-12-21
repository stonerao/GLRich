export const walkDefaults = {
    enabled: false, profile: 'alumina', moveSpeed: 3.2, runSpeed: 6, lookSpeed: 0.0014,
    radius: 0.35, height: 1.8, eyeHeight: 1.65, stepHeight: 0.3,
    gravity: 18, maxFallSpeed: 18, minimumY: -5, maxSlopeDegrees: 45,
    near: 0.1, fov: 65, fixedStep: 1 / 60, maxFrameDelta: 0.1,
    debugLayer: 2, pointerLockTimeoutMs: 5000,
    collision: { manifestUrl: '', geometryUrl: '', sourceHash: '', vegetationRef: '', includeTrunks: true }
};

export function configureWalk(config = {}) {
    const value = { ...walkDefaults, ...config, collision: { ...walkDefaults.collision, ...config.collision } };
    if (!value.enabled) return value;
    if (value.profile !== 'alumina') throw new Error('未知的第一人称漫游预设');
    for (const key of ['moveSpeed', 'runSpeed', 'lookSpeed', 'radius', 'height', 'eyeHeight', 'gravity', 'maxFallSpeed', 'near', 'fov', 'fixedStep', 'maxFrameDelta', 'pointerLockTimeoutMs']) {
        if (!Number.isFinite(value[key]) || value[key] <= 0) throw new Error(`漫游配置必须为正数: ${key}`);
    }
    if (value.height < value.radius * 2 || value.eyeHeight > value.height || value.eyeHeight < value.radius
        || !Number.isFinite(value.stepHeight) || value.stepHeight < 0 || !Number.isFinite(value.maxSlopeDegrees) || value.maxSlopeDegrees <= 0 || value.maxSlopeDegrees >= 90
        || !Number.isFinite(value.minimumY) || value.fov >= 180 || value.fixedStep > value.maxFrameDelta
        || !Number.isInteger(value.debugLayer) || value.debugLayer < 0 || value.debugLayer > 31) throw new Error('漫游人体尺寸、坡度或相机配置无效');
    return value;
}

export const walkMethods = [
    { name: 'prepareFromRef', title: '准备并选择地面', description: '实际对象引用只限定目标；等待用户选取安全地面，不从包围盒生成起点', params: [{ name: 'ref', type: 'string' }] },
    { name: 'prepareFromGround', title: '按实际射线准备起点', description: '仅可信指针射线输入，执行BVH坡度、范围和人体净空校验', params: [{ name: 'ray', type: 'object', required: true }] },
    { name: 'getWalkState', title: '读取漫游准备和锁定状态' },
    { name: 'startPrepared', title: '开始已准备漫游', description: '必须由真实手势请求鼠标锁定，实际锁定事件后才成功' },
    { name: 'pausePrepared', title: '暂停并释放鼠标' },
    { name: 'resumePrepared', title: '继续漫游', description: '保留位置；真实手势取得鼠标锁定后恢复' },
    { name: 'exitPrepared', title: '退出并恢复相机' },
    { name: 'setWalkDebug', title: '显示碰撞白模', params: [{ name: 'visible', type: 'boolean', required: true }] }
];
