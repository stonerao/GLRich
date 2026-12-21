import * as THREE from 'three';

export function resolveComponent(scene, ref) {
    if (!ref) return null;
    const candidates = scene.componentManager?.getAll?.() || [...(scene.componentManager?.components?.values() || []), ...(scene.componentManager?.pendingComponents?.values() || [])];
    const matches = candidates.filter(component => component.name === ref || component.config?.id === ref || component.uuid === ref);
    if (matches.length > 1) throw new Error(`组件引用不唯一: ${ref}`);
    return matches[0] || scene.get?.(ref) || null;
}

export function compileModel(source, config) {
    const levels = config.levels.length ? config.levels : [{ node: config.node, distance: 0 }];
    const nodes = levels.map(level => {
        const node = level.node ? source.getObjectByName(level.node) : source;
        if (!node) throw new Error(`实体模型节点不存在: ${level.node}`);
        let meshes = 0; node.traverse(child => { if (child.isMesh) meshes++; });
        if (!meshes) throw new Error(`实体模型节点没有网格: ${level.node}`);
        return { node, distance: level.distance };
    });
    return { nodes, config };
}

/** 保留源节点局部矩阵和共享资源；不做 fit、居中或把全部 LOD 网格合并。 */
export function instantiateModel(asset, id, layer, eventEmitter) {
    const root = new THREE.Group(), lod = new THREE.LOD(); lod.autoUpdate = false;
    for (const level of asset.nodes) lod.addLevel(level.node.clone(true), level.distance, asset.config.hysteresis);
    root.position.fromArray(asset.config.offset); root.rotation.fromArray([...asset.config.rotation, 'XYZ']); root.scale.setScalar(asset.config.scale);
    root.add(lod); root.userData.lod = lod;
    root.traverse(object => { object.layers.set(layer); object.userData.__w3dRealtimeEntityId = id; object.userData.entityId = id; object.userData.eventEmitter = eventEmitter; });
    return root;
}

export function disposeOwnedVisual(object) {
    if (!object) return;
    object.removeFromParent();
    object.traverse(child => {
        child.geometry?.dispose();
        for (const material of Array.isArray(child.material) ? child.material : child.material ? [child.material] : []) material.dispose();
    });
}
