import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, Object3D, } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const unitBox = new BoxGeometry(1, 1, 1);
const unitCylinder = new CylinderGeometry(0.5, 0.5, 1, 12);
export function part(parent, material, size, position, geometry = unitBox) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    parent.add(mesh);
    return mesh;
}
export function cylinder(parent, material, diameter, height, position) {
    return part(parent, material, [diameter, height, diameter], position, unitCylinder);
}
export function place(parent, id, position, yaw = 0) {
    const group = new Group();
    group.name = id;
    group.position.set(...position);
    group.rotation.y = yaw;
    parent.add(group);
    return group;
}
export function batch(parent, name, prototype, placements) {
    const perMaterial = new Map();
    prototype.updateMatrixWorld(true);
    for (const child of prototype.children) {
        const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        geometry.applyMatrix4(child.matrixWorld);
        const sameMaterial = perMaterial.get(child.material);
        if (sameMaterial)
            sameMaterial.push(geometry);
        else
            perMaterial.set(child.material, [geometry]);
    }
    const pose = new Object3D();
    const matrices = placements.map(({ position, yaw = 0 }) => {
        pose.position.set(...position);
        pose.rotation.y = yaw;
        pose.updateMatrix();
        return pose.matrix.clone();
    });
    for (const [material, pieces] of perMaterial) {
        const geometry = mergeGeometries(pieces);
        for (const piece of pieces)
            piece.dispose();
        if (!geometry)
            throw new Error('无法合并站内展示原型 ' + name);
        const mesh = new InstancedMesh(geometry, material, placements.length);
        mesh.name = name + '/' + material.name;
        mesh.userData.instanceIds = placements.map(({ id }) => id);
        matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
        mesh.computeBoundingSphere();
        parent.add(mesh);
    }
}
