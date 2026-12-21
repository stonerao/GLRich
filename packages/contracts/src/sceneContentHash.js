export async function sceneContentHash(project) {
    const sort = value => Array.isArray(value) ? value.map(sort) : value && typeof value === 'object'
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])])) : value;
    const { savedAt, ...content } = project;
    // 网格目录是加载后补全的派生信息；相机浮点舍入只消除 OrbitControls 的计算误差。
    const stable = JSON.parse(JSON.stringify(content));
    for (const component of stable.components || []) {
        delete component.modelStructureTree;
        delete component.meshNames;
        delete component.meshCount;
        delete component.methodDefinitions;
    }
    const round = value => Math.round(value * 1e9) / 1e9;
    for (const key of ['position', 'lookAt']) if (Array.isArray(stable.scene?.camera?.[key])) {
        stable.scene.camera[key] = stable.scene.camera[key].map(round);
    }
    const target = stable.scene?.controls?.target;
    if (target) for (const key of ['x', 'y', 'z']) if (typeof target[key] === 'number') target[key] = round(target[key]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(sort(stable))));
    return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}
