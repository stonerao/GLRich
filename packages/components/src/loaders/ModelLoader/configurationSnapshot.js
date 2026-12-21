const axes = ['x', 'y', 'z'];
const transforms = ['position', 'rotation', 'scale'];
const materialFields = ['color', 'transparent', 'opacity', 'wireframe', 'side', 'depthWrite', 'depthTest', 'metalness', 'roughness', 'emissive', 'emissiveIntensity', 'alphaTest', 'envMapIntensity', 'lightMapIntensity'];
const materialsOf = mesh => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter(Boolean);

export function captureMeshConfiguration(mesh) {
    return {
        transforms: Object.fromEntries(transforms.map(key => [key, Object.fromEntries(axes.map(axis => [axis, mesh[key][axis]]))])),
        materials: materialsOf(mesh).map(material => Object.fromEntries(materialFields.filter(key => material[key] !== undefined).map(key => [key, material[key]?.isColor ? material[key].clone() : material[key]])))
    };
}

const materialConfig = (config, mesh) => {
    const reference = config.mesh?.[mesh.name]?.material;
    return { ...(reference ? config.material?.[reference] : {}), ...(config.material?.[mesh.material?.name || mesh.name] || {}) };
};

export function restoreRemovedMeshConfiguration(mesh, defaults, previous, next) {
    const oldMesh = previous.mesh?.[mesh.name] || {}, nextMesh = next.mesh?.[mesh.name] || {};
    for (const key of transforms) for (const axis of axes) {
        if (oldMesh[key]?.[axis] !== undefined && nextMesh[key]?.[axis] === undefined) mesh[key][axis] = defaults.transforms[key][axis];
    }
    const oldMaterial = materialConfig(previous, mesh), nextMaterial = materialConfig(next, mesh);
    const removed = new Set(materialFields.filter(key => oldMaterial[key] !== undefined && nextMaterial[key] === undefined));
    // opacity < 1 会隐式开启透明，撤销该覆盖时也要恢复原透明标志。
    if (removed.has('opacity') && nextMaterial.transparent === undefined) removed.add('transparent');
    materialsOf(mesh).forEach((material, index) => {
        const baseline = defaults.materials[index];
        if (!baseline) return;
        for (const key of removed) {
            if (baseline[key] === undefined) continue;
            if (baseline[key]?.isColor && material[key]?.copy) material[key].copy(baseline[key]);
            else material[key] = baseline[key];
        }
        if (removed.size) material.needsUpdate = true;
    });
}
