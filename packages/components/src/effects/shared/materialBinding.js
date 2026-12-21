/** 只恢复本绑定仍持有的材质；其它组件替换的材质与数组槽位保持不变。 */
export function restoreMaterialBinding(mesh, original, installed) {
    if (mesh.material === installed || (Array.isArray(mesh.material) && Array.isArray(installed)
        && mesh.material.length === installed.length && mesh.material.every((material, index) => material === installed[index]))) {
        mesh.material = original;
        return;
    }
    const previous = Array.isArray(original) ? original : [original];
    const replacements = Array.isArray(installed) ? installed : [installed];
    const owned = new Map(replacements.map((material, index) => [material, previous[index]]));
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(material => owned.get(material) || material);
    else if (owned.has(mesh.material)) mesh.material = owned.get(mesh.material);
}
