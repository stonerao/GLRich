import * as THREE from 'three';

export function prepareTreeParts(prototype, treeHeight) {
    prototype.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(prototype);
    const center = bounds.getCenter(new THREE.Vector3());
    const height = bounds.getSize(new THREE.Vector3()).y;
    if (!Number.isFinite(height) || height <= 0) throw new Error('树模型没有有效的树冠高度');
    const scale = treeHeight / height;
    const parts = [];
    prototype.traverse(mesh => {
        if (!mesh.isMesh) return;
        const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
        geometry.translate(-center.x, -bounds.min.y, -center.z).scale(scale, scale, scale);
        const adaptMaterial = original => {
            const material = original.clone();
            material.envMapIntensity = 0.6;
            if (/leaves/i.test(material.name)) {
                material.transparent = false; material.depthWrite = true; material.alphaTest = 0.35; material.alphaToCoverage = true;
                material.color.setRGB(0.92, 1.08, 0.86); material.emissive?.setRGB(0.025, 0.04, 0.012);
            }
            material.roughness = 0.85; material.metalness = 0;
            return material;
        };
        parts.push({ geometry, material: Array.isArray(mesh.material) ? mesh.material.map(adaptMaterial) : adaptMaterial(mesh.material) });
    });
    if (!parts.length) throw new Error('树模型没有可实例化网格');
    return parts;
}

export function disposeTreeParts(parts) {
    for (const part of parts || []) { part.geometry.dispose(); for (const material of Array.isArray(part.material) ? part.material : [part.material]) material.dispose(); }
}

export function releaseLoadedModel(model) {
    // LoaderManager 返回独立几何和材质；贴图仍由加载缓存共享，不能在组件中释放。
    model?.traverse(mesh => { mesh.geometry?.dispose(); for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material?.dispose(); });
}
