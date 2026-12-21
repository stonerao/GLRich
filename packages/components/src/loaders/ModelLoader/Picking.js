import { BufferGeometry, InstancedMesh, Matrix4, Mesh, Object3D, Ray } from 'three';
import { MeshBVH, ObjectBVH } from 'three-mesh-bvh';
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker';

const trees = new WeakMap();
const builds = new Set();
const options = { indirect: true, targetLeafSize: 8 };
let worker = null;

// 多个相同模型只构建一份索引，串行复用 Worker，避免把正在绘制的缓冲区转移出去。
async function buildNext() {
    if (worker || !builds.size) return;
    let active;
    try {
        active = new GenerateMeshBVHWorker();
        worker = active;
        while (builds.size && active === worker) {
            const [entry] = builds, { geometry } = entry;
            const copy = new BufferGeometry();
            copy.setAttribute('position', geometry.attributes.position.clone());
            if (geometry.index) copy.setIndex(geometry.index.clone());
            copy.groups = geometry.groups.slice();
            const tree = await active.generate(copy, options);
            builds.delete(entry);
            if (entry.refs && valid(entry)) {
                entry.tree = MeshBVH.deserialize(MeshBVH.serialize(tree, { cloneBuffers: false }), geometry, { setIndex: false, indirect: true });
            }
        }
    } catch {
        // Worker 被宿主禁用时继续使用原始射线检测。
        if (!active || worker === active) builds.clear();
    } finally {
        if (worker === active) {
            worker.dispose();
            worker = null;
        }
    }
}

function valid(entry) {
    const { geometry, position, index } = entry;
    return geometry.attributes.position === position && position.version === entry.positionVersion &&
        geometry.index === index && index?.version === entry.indexVersion;
}

function acquire(geometry) {
    let entry = trees.get(geometry);
    if (!entry || !valid(entry)) {
        const { attributes: { position }, index } = geometry;
        entry = { geometry, position, index, positionVersion: position.version, indexVersion: index?.version, refs: 0, tree: null };
        trees.set(geometry, entry);
        if (typeof globalThis.Worker === 'function') {
            builds.add(entry);
            queueMicrotask(buildNext);
        } else if (typeof window === 'undefined') {
            entry.tree = new MeshBVH(geometry, options);
        }
    }
    entry.refs++;
    return entry;
}

function release(entry) {
    if (--entry.refs) return;
    if (trees.get(entry.geometry) === entry) trees.delete(entry.geometry);
    builds.delete(entry);
    if (!builds.size && worker) {
        worker.dispose();
        worker = null;
    }
}

function dense(geometry) {
    const position = geometry.attributes.position;
    return (geometry.index?.count ?? position.count) >= 30000 && !position.isInterleavedBufferAttribute &&
        position.array instanceof Float32Array && geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity;
}

export function scheduleModelPicking(root, picker) {
    if (!globalThis.requestIdleCallback) return installModelPicking(root, picker);
    let dispose;
    const id = globalThis.requestIdleCallback(() => {
        dispose = installModelPicking(root, picker);
    }, { timeout: 1000 });
    return () => {
        globalThis.cancelIdleCallback(id);
        dispose?.();
    };
}

/** 静态模型中的普通网格可加速，实例网格沿用 Three 的原生拾取。 */
export function installModelPicking(root, picker) {
    const meshes = [], nodes = [], instances = [];
    let supported = true;
    root.traverse(node => {
        if (!supported) return;
        nodes.push(node);
        if (!node.isMesh) {
            if (node.raycast !== Object3D.prototype.raycast) supported = false;
        } else if (node.raycast !== (node.isInstancedMesh ? InstancedMesh : Mesh).prototype.raycast || node.isSkinnedMesh ||
            node.isBatchedMesh || node.morphTargetInfluences || !node.geometry?.attributes.position) {
            supported = false;
        } else {
            meshes.push(node);
            if (node.isInstancedMesh) instances.push(node);
        }
    });
    if (!supported) return;
    const regular = meshes.filter(mesh => !mesh.isInstancedMesh);
    if (regular.length < 64 && !regular.some(mesh => dense(mesh.geometry))) return;

    const entries = new Map(), off = [];
    const ray = new Ray(), inverse = new Matrix4();
    const order = new Map(), bounds = [];
    let spatial = null, checkedFrame;
    const intersect = (mesh, caster, hits) => {
        if (!mesh.layers.test(caster.layers)) return;
        const entry = entries.get(mesh.geometry);
        if (entry?.tree && valid(entry) && mesh.raycast === Mesh.prototype.raycast && dense(mesh.geometry)) {
            entry.tree.raycastObject3D(mesh, caster, hits);
        } else mesh.raycast(caster, hits);
    };
    for (const mesh of regular) {
        const { geometry } = mesh;
        if (!dense(geometry)) continue;
        if (!entries.has(geometry)) entries.set(geometry, acquire(geometry));
        if (!mesh.children.length) off.push(picker.registerAccelerator(mesh, (caster, hits) => {
            intersect(mesh, caster, hits);
            return true;
        }));
    }
    if (regular.length >= 64) {
        root.updateWorldMatrix(true, true);
        spatial = new ObjectBVH(regular, { matrixWorld: root.matrixWorld, targetLeafSize: 4, includeInstances: false });
        meshes.forEach((mesh, i) => order.set(mesh, i));
        for (const mesh of regular) {
            const position = mesh.geometry.attributes.position;
            bounds.push({ mesh, matrix: mesh.matrixWorld.clone(), position, version: position.version });
        }
    }
    const dispose = () => {
        if (!off.length) return;
        for (const unregister of off.splice(0)) unregister();
        for (const entry of entries.values()) release(entry);
        entries.clear();
        for (const node of nodes) {
            node.removeEventListener('childadded', dispose);
            node.removeEventListener('childremoved', dispose);
        }
    };
    for (const node of nodes) {
        node.addEventListener('childadded', dispose);
        node.addEventListener('childremoved', dispose);
    }
    off.push(picker.registerAccelerator(root, (caster, hits) => {
        let candidates = meshes;
        // 静止帧内的连续拾取共享检查结果。外部动画和变换更新后再校验包围盒。
        const frames = picker.scene.editorFrames;
        const stableFrame = frames?.sleeping && !frames.dirty ? frames.lastDraw : undefined;
        if (spatial && (stableFrame === undefined || checkedFrame !== stableFrame)) {
            let moved = false;
            for (const { mesh, matrix, position, version } of bounds) {
                if (mesh.geometry.attributes.position !== position || position.version !== version) {
                    dispose();
                    return false;
                }
                if (!matrix.equals(mesh.matrixWorld)) {
                    matrix.copy(mesh.matrixWorld);
                    moved = true;
                }
            }
            if (moved) spatial.refit();
            checkedFrame = stableFrame;
        }
        if (spatial) {
            ray.copy(caster.ray).applyMatrix4(inverse.copy(root.matrixWorld).invert());
            // ObjectBVH 会递归收集子网格。实例矩阵可独立改变，实例网格始终只走一次原生求交。
            candidates = instances.slice();
            spatial.shapecast({
                intersectsBounds: box => ray.intersectsBox(box),
                intersectsObject: mesh => {
                    if (!mesh.isInstancedMesh) candidates.push(mesh);
                    return false;
                }
            });
            // 同距离命中仍按原始场景树顺序判定。
            candidates.sort((a, b) => order.get(a) - order.get(b));
        }
        for (const mesh of candidates) intersect(mesh, caster, hits);
        return true;
    }));
    return dispose;
}
