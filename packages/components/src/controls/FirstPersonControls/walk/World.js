import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker';

export class WalkCollisionWorld {
    constructor(scene, config) {
        this.scene = scene; this.config = config; this.abort = new AbortController();
        this.geometry = new THREE.BufferGeometry(); this.ray = new THREE.Ray();
        this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.28, depthWrite: false }));
        this.mesh.name = '第一人称-碰撞白模'; this.mesh.layers.set(config.debugLayer); this.mesh.visible = false;
        this.mesh.userData.walkCollisionDebug = true;
    }

    /** @param {AbortSignal} [signal] */
    async load(signal) {
        const config = this.config.collision;
        if (!config.manifestUrl || !config.geometryUrl) throw new Error('请配置碰撞清单和二进制资源');
        const activeSignal = signal ? globalThis.AbortSignal.any([signal, this.abort.signal]) : this.abort.signal;
        const read = async (url, type) => {
            const resolver = this.scene.options?.assetUrlResolver;
            const response = resolver ? await resolver.fetch(url, { signal: activeSignal }) : await fetch(url, { signal: activeSignal });
            if (!response.ok) throw new Error(`碰撞场景加载失败 (${response.status})`);
            return response[type]();
        };
        const [manifest, buffer] = await Promise.all([read(config.manifestUrl, 'json'), read(config.geometryUrl, 'arrayBuffer')]);
        activeSignal.throwIfAborted();
        this.setData(manifest, buffer, this.trunks());
        if (typeof globalThis.Worker === 'function') {
            this.worker = new GenerateMeshBVHWorker();
            try { this.bvh = await this.worker.generate(this.geometry, { targetLeafSize: 8 }); }
            finally { this.worker?.dispose(); this.worker = null; }
        } else this.bvh = new MeshBVH(this.geometry, { targetLeafSize: 8 });
        activeSignal.throwIfAborted();
        return this;
    }

    trunks() {
        const config = this.config.collision;
        if (!config.includeTrunks) return [];
        const matches = [...this.scene.componentManager.components.values()].filter(component =>
            [component.name, component.config?.id, component.uuid].includes(config.vegetationRef));
        if (matches.length !== 1 || !matches[0].ready || !matches[0].instances?.trunks) throw new Error('厂区植被尚未就绪或引用不唯一');
        return matches[0].instances.trunks;
    }

    setData(manifest, buffer, trunks = []) {
        if (this.config.collision.sourceHash && manifest.sourceHash !== this.config.collision.sourceHash) throw new Error('碰撞数据与配置来源版本不一致');
        const expected = manifest.positionCount * 12 + manifest.indexCount * 4;
        if (!Number.isInteger(manifest.positionCount) || manifest.positionCount <= 0 || !Number.isInteger(manifest.indexCount)
            || manifest.indexCount <= 0 || manifest.indexCount % 3 || expected !== buffer.byteLength || manifest.bytes !== buffer.byteLength
            || !['min', 'max'].every(key => Array.isArray(manifest.bounds?.[key]) && manifest.bounds[key].length === 3 && manifest.bounds[key].every(Number.isFinite))) throw new Error('碰撞清单或二进制数据损坏');
        this.manifest = structuredClone(manifest);
        const positions = Array.from(new Float32Array(buffer, 0, manifest.positionCount * 3));
        const indices = Array.from(new Uint32Array(buffer, manifest.positionCount * 12, manifest.indexCount));
        for (const { position: [x, y, z], scale } of trunks) {
            const start = positions.length / 3;
            for (let index = 0; index < 8; index++) {
                const angle = index * Math.PI / 4;
                const px = x + Math.cos(angle) * scale, pz = z + Math.sin(angle) * scale;
                positions.push(px, y, pz, px, y + 5 * scale, pz);
            }
            for (let index = 0; index < 8; index++) {
                const a = start + index * 2, b = start + ((index + 1) % 8) * 2;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        this.geometry.setIndex(indices); this.geometry.computeBoundingBox();
    }

    floor(position, above = 0.4, below = 0.5) {
        this.ray.origin.copy(position).y += above; this.ray.direction.set(0, -1, 0);
        const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, above + below);
        return hit && this.validSlope(hit) ? hit : null;
    }

    hasHeadroom(position, height) {
        this.ray.origin.copy(position).y += 0.02; this.ray.direction.set(0, 1, 0);
        return !this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, height - 0.02);
    }

    validSlope(hit) { return Math.abs(hit.face.normal.y) >= Math.cos(this.config.maxSlopeDegrees * Math.PI / 180); }
    contains(point) { return this.manifest.bounds.min.every((value, index) => point.getComponent(index) > value)
        && this.manifest.bounds.max.every((value, index) => point.getComponent(index) < value); }

    dispose() {
        if (this.disposed) return;
        this.disposed = true; this.abort.abort(); this.worker?.dispose(); this.worker = null;
        this.mesh.removeFromParent(); this.geometry.dispose(); this.mesh.material.dispose(); this.bvh = null;
    }
}
