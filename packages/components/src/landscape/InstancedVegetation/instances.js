import * as THREE from 'three';
import { createCanopyMaterial } from './canopy.js';

export function createTreeInstances(points, parts, canopy, render, group, config) {
    const { chunkSize, nearDistance, nearLimit, updateDistance } = config.lod;
    const farMaterial = createCanopyMaterial(canopy.texture, THREE);
    const shadowData = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
        const distance = Math.hypot(((i % 64) - 31.5) / 32, (Math.floor(i / 64) - 31.5) / 32);
        const alpha = Math.max(0, 1 - distance) ** 1.4 * 255;
        shadowData.set([alpha, alpha, alpha, 255], i * 4);
    }
    const shadowTexture = new THREE.DataTexture(shadowData, 64, 64);
    shadowTexture.needsUpdate = true;
    const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const shadowMaterial = new THREE.MeshBasicMaterial({
        color: config.shadow.color,
        alphaMap: shadowTexture,
        transparent: true,
        opacity: config.shadow.opacity,
        depthWrite: false
    });
    const tint = new THREE.Color();
    const transform = new THREE.Object3D();
    const writeTree = (mesh, slot, point) => {
        transform.position.copy(point.position);
        transform.rotation.set(0, point.rotation, 0);
        transform.scale.setScalar(point.scale);
        transform.updateMatrix();
        mesh.setMatrixAt(slot, transform.matrix);
        tint.setRGB(point.tint * 0.96, point.tint, point.tint * 0.92);
        mesh.setColorAt(slot, tint);
    };
    const near = parts.map(({ geometry, material }) => {
        const mesh = new THREE.InstancedMesh(geometry, material, nearLimit);
        mesh.name = '外围树林-近景';
        mesh.count = 0;
        mesh.visible = false;
        mesh.castShadow = config.shadow.castShadow;
        mesh.receiveShadow = config.shadow.receiveShadow;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, tint);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        return mesh;
    });
    const meshes = [...near];
    const chunks = new Map();
    const pointChunks = [];
    const slots = new Int32Array(points.length);
    const shadowSlots = new Int32Array(points.length);
    const hidden = new Set();
    let batching = false;
    points.forEach((point, index) => {
        const key = `${Math.floor(point.position.x / chunkSize)},${Math.floor(point.position.z / chunkSize)}`;
        if (!chunks.has(key)) chunks.set(key, { indices: [] });
        const chunk = chunks.get(key);
        slots[index] = chunk.indices.length;
        shadowSlots[index] = chunk.indices.length;
        chunk.indices.push(index);
        pointChunks[index] = chunk;
    });
    canopy.geometry.computeBoundingSphere();
    const canopyRadius = canopy.geometry.boundingSphere.radius + canopy.geometry.boundingSphere.center.length();
    chunks.forEach((chunk) => {
        const far = new THREE.InstancedMesh(canopy.geometry, farMaterial, chunk.indices.length);
        far.name = '外围树林-远景';
        far.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const shadows = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, chunk.indices.length);
        shadows.name = '外围树林-地面遮蔽';
        shadows.visible = config.shadow.enabled;
        shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const bounds = new THREE.Box3();
        let padding = 0;
        chunk.indices.forEach((index, slot) => {
            const point = points[index];
            writeTree(far, slot, point);
            bounds.expandByPoint(point.position);
            padding = Math.max(padding, canopyRadius * point.scale);
            transform.position.copy(point.position).add(new THREE.Vector3(...config.shadow.offset));
            transform.rotation.set(0, 0, 0);
            transform.scale.setScalar(canopy.width * point.scale * config.shadow.scale);
            transform.updateMatrix();
            shadows.setMatrixAt(slot, transform.matrix);
        });
        // 树冠在 shader 中朝向相机，包围体需覆盖绕树根旋转的全部角度，避免分块边缘误剔除。
        far.boundingBox = bounds.expandByScalar(padding);
        far.boundingSphere = far.boundingBox.getBoundingSphere(new THREE.Sphere());
        far.instanceColor.setUsage(THREE.DynamicDrawUsage);
        shadows.computeBoundingSphere();
        chunk.far = far;
        chunk.shadows = shadows;
        chunk.active = [...chunk.indices];
        meshes.push(far, shadows);
    });
    group.add(...meshes);

    const markUpdated = (mesh, slot) => {
        // 不清空尚未上传的范围：屏幕外的块可能连续切换 LOD，重新可见时仍需补齐这些更新。
        mesh.instanceMatrix.addUpdateRange(slot * 16, 16);
        mesh.instanceColor.addUpdateRange(slot * 3, 3);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
    };
    const removeFar = (index) => {
        const chunk = pointChunks[index];
        const mesh = chunk.far;
        const slot = slots[index];
        const last = chunk.active.pop();
        mesh.count--;
        // 用末尾实例填补空位，仅移动一个矩阵和颜色，无需重排整片树林。
        if (last !== index) {
            chunk.active[slot] = last;
            slots[last] = slot;
            mesh.getMatrixAt(mesh.count, transform.matrix);
            mesh.getColorAt(mesh.count, tint);
            mesh.setMatrixAt(slot, transform.matrix);
            mesh.setColorAt(slot, tint);
            markUpdated(mesh, slot);
        }
        slots[index] = -1;
    };
    const addFar = (index) => {
        const chunk = pointChunks[index];
        const mesh = chunk.far;
        const slot = mesh.count++;
        chunk.active.push(index);
        slots[index] = slot;
        writeTree(mesh, slot, points[index]);
        markUpdated(mesh, slot);
    };
    const lastCamera = new THREE.Vector3(Infinity, Infinity, Infinity);
    let selected = [];
    const update = () => {
        const position = render.camera.position;
        if (position.distanceToSquared(lastCamera) < updateDistance * updateDistance) return;
        lastCamera.copy(position);
        const candidates = [];
        const minX = Math.floor((position.x - nearDistance) / chunkSize);
        const maxX = Math.floor((position.x + nearDistance) / chunkSize);
        const minZ = Math.floor((position.z - nearDistance) / chunkSize);
        const maxZ = Math.floor((position.z + nearDistance) / chunkSize);
        for (let x = minX; x <= maxX; x++) {
            for (let z = minZ; z <= maxZ; z++) {
                const chunk = chunks.get(`${x},${z}`);
                if (!chunk) continue;
                chunk.indices.forEach((index) => {
                    const distance = points[index].position.distanceToSquared(position);
                    if (!hidden.has(index) && distance < nearDistance * nearDistance) candidates.push({ index, distance });
                });
            }
        }
        const next = candidates
            .sort((a, b) => a.distance - b.distance || a.index - b.index)
            .slice(0, nearLimit)
            .map(({ index }) => index)
            .sort((a, b) => a - b);
        if (next.length === selected.length && next.every((index, i) => index === selected[i])) return;
        const nearest = new Set(next);
        selected.forEach((index) => {
            if (!nearest.has(index) && !hidden.has(index)) addFar(index);
        });
        next.forEach((index, slot) => {
            if (slots[index] !== -1) removeFar(index);
            near.forEach((mesh) => writeTree(mesh, slot, points[index]));
        });
        near.forEach((mesh) => {
            mesh.count = next.length;
            mesh.visible = next.length > 0;
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
            mesh.computeBoundingSphere();
        });
        selected = next;
    };
    update();
    group.userData.vegetation = {
        trees: points.length,
        nearLimit,
        width: canopy.width,
        getTree: (index) => {
            const point = points[index];
            return point ? { position: point.position.toArray(), scale: point.scale, visible: !hidden.has(index) } : null;
        },
        setTreeVisible: (index, visible) => {
            if (visible === !hidden.has(index)) return;
            if (visible) {
                hidden.delete(index);
                addFar(index);
            } else {
                hidden.add(index);
                if (slots[index] !== -1) removeFar(index);
            }
            const point = points[index];
            const shadow = pointChunks[index].shadows;
            transform.position.copy(point.position).add(new THREE.Vector3(...config.shadow.offset));
            transform.rotation.set(0, 0, 0);
            transform.scale.setScalar(visible ? canopy.width * point.scale * config.shadow.scale : 0);
            transform.updateMatrix();
            shadow.setMatrixAt(shadowSlots[index], transform.matrix);
            shadow.instanceMatrix.addUpdateRange(shadowSlots[index] * 16, 16);
            shadow.instanceMatrix.needsUpdate = true;
            if (!batching) {
                lastCamera.set(Infinity, Infinity, Infinity);
                update();
            }
        },
        setTreesVisible: (indices, visible) => {
            // 隔离观察会修改大量树木，完成批量槽位更新后只重新选择一次近景。
            batching = true;
            try { indices.forEach(index => group.userData.vegetation.setTreeVisible(index, visible)); }
            finally { batching = false; lastCamera.set(Infinity, Infinity, Infinity); update(); }
        },
        trunks: points.filter(({ position: p }) => p.x > config.generation.plantBounds[0] && p.x < config.generation.plantBounds[1] && p.z > config.generation.plantBounds[2] && p.z < config.generation.plantBounds[3])
            .map(({ position, scale }) => ({ position: position.toArray(), scale }))
    };
    near.forEach(mesh => { mesh.userData.vegetationIndex = slot => selected[slot]; });
    chunks.forEach(chunk => { chunk.far.userData.vegetationIndex = slot => chunk.active[slot]; });
    return {
        ...group.userData.vegetation, update, near, chunks,
        getStatus: () => ({ trees: points.length, hidden: hidden.size, near: selected.length, far: [...chunks.values()].reduce((total, chunk) => total + chunk.far.count, 0), chunks: chunks.size }),
        dispose() {
        meshes.forEach((mesh) => {
            mesh.removeFromParent();
            mesh.dispose();
        });
        farMaterial.dispose();
        shadowGeometry.dispose();
        shadowMaterial.dispose();
        shadowTexture.dispose();
        delete group.userData.vegetation;
        }
    };
}
