import { Line, Material, Mesh, Object3D, Points, Sprite, Texture, type BufferGeometry } from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

export function disposeMapObject(root: Object3D, removeRoot = true) {
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>();
    root.traverse(object => {
        if (object instanceof CSS2DObject) object.element.remove();
        if (!(object instanceof Mesh || object instanceof Line || object instanceof Points || object instanceof Sprite)) return;
        if (!(object instanceof Sprite)) geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            materials.add(material);
            for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
        }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
    root.clear(); if (removeRoot) root.removeFromParent();
}
