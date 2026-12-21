import * as THREE from 'three';
import { roundedFlowPath } from './paths.js';
import { createFlowRoute } from './routes.js';
import { createProductionLabel } from './labels.js';

function frontGeometry(source) {
    const geometry = source.clone();
    const positions = geometry.getAttribute('position');
    const indices = source.index?.array || Array.from({ length: positions.count }, (_, index) => index);
    const kept = [];
    for (let index = 0; index < indices.length; index += 3) {
        if ([indices[index], indices[index + 1], indices[index + 2]].every((vertex) => positions.getZ(vertex) > 1)) kept.push(indices[index], indices[index + 1], indices[index + 2]);
    }
    geometry.setIndex(kept);
    return geometry;
}

export class ProductDispatch {
    constructor(prototype, time, viewport, profile, config, fontFamily) {
        this.config = config;
        this.group = new THREE.Group();
        this.group.name = 'production-product-dispatch';
        this.sharedGeometries = new Set();
        this.sharedTextures = new Set();
        this.truck = new THREE.Group();
        this.truck.name = 'production-flatbed-truck';
        const source = prototype.getObjectByName(config.vehicleNode);
        if (!source) throw new Error(`发运车辆模型节点不存在: ${config.vehicleNode}`);
        source.children.forEach((part) => {
            const original = part.material;
            const whole = /tire|body_black|orange2|red$/.test(original.name);
            const geometry = whole ? part.geometry : frontGeometry(part.geometry);
            if (whole) this.sharedGeometries.add(geometry);
            if (original.map) this.sharedTextures.add(original.map);
            const material = new THREE.MeshBasicMaterial({ color: original.color, map: original.map, toneMapped: false });
            this.truck.add(new THREE.Mesh(geometry, material));
        });
        const platform = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.22, 5.5), new THREE.MeshBasicMaterial({ color: '#637f89', toneMapped: false }));
        platform.position.set(0, 1.62, -1.75);
        this.truck.add(platform);
        this.bags = new THREE.Group();
        this.truck.add(this.bags);
        const sackGeometry = new THREE.CapsuleGeometry(0.44, 0.6, 3, 6);
        const sackMaterial = new THREE.MeshBasicMaterial({ color: '#f0e8cd', toneMapped: false });
        const strapGeometry = new THREE.BoxGeometry(0.07, 1.35, 0.94);
        const strapMaterial = new THREE.MeshBasicMaterial({ color: '#567b81', toneMapped: false });
        for (let index = 0; index < 6; index++) {
            const bag = new THREE.Group();
            const sack = new THREE.Mesh(sackGeometry, sackMaterial);
            const strap = new THREE.Mesh(strapGeometry, strapMaterial);
            const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.12, 1.28), new THREE.MeshBasicMaterial({ color: '#9d8867', toneMapped: false }));
            pallet.position.y = -0.72;
            bag.position.set(index % 2 ? 0.58 : -0.58, 2.5, -3.5 + Math.floor(index / 2) * 1.65);
            bag.add(sack, strap, pallet);
            this.bags.add(bag);
        }
        const road = profile.inspectionRoutes.find(route => route.id === config.roadRef)?.points;
        if (!road || !config.waypointIndices.every(index => road[index])) throw new Error('发运道路或路径点不存在');
        const start = [road[0][0], config.groundY, config.loadingZ];
        this.path = roundedFlowPath([start, ...config.waypointIndices.map(index => road[index])], config.radius);
        this.route = createFlowRoute({ id: 'product-dispatch', path: this.path, kind: 'main' }, time, viewport, profile.flowColors);
        this.label = createProductionLabel('包装装车 · 道路发运', '#d8e9d4', String(profile.chapterCount).padStart(2, '0'), fontFamily);
        this.label.position.set(start[0], 10, start[2]);
        this.group.add(this.truck, this.route.group, this.label);
        this.point = new THREE.Vector3();
        this.tangent = new THREE.Vector3();
        this.loaded = 0;
        this.status = '包装装车';
    }

    update(time, visible, display) {
        this.group.visible = visible;
        if (!visible) return;
        // 与第九章起点对齐；包装、装载、发运均直接由讲解时间采样，回拖不累加事件。
        const cycle = ((time + this.config.phaseOffset) % this.config.period + this.config.period) % this.config.period;
        const progress = THREE.MathUtils.clamp((cycle - this.config.loadSeconds) / this.config.travelSeconds, 0, 1);
        this.loaded = Math.min(6, Math.floor(cycle / this.config.loadSeconds * 6) + 1);
        this.status = cycle < this.config.loadSeconds ? `包装装车 ${this.loaded} / 6` : progress < 1 ? '成品沿道路发运' : '到达发运接驳点';
        this.path.sample(progress * this.path.length, this.point, this.tangent);
        this.truck.position.copy(this.point);
        this.truck.rotation.y = Math.atan2(this.tangent.x, this.tangent.z);
        this.truck.visible = display.cargo;
        this.bags.children.forEach((bag, index) => { bag.visible = index < this.loaded; });
        this.route.present(0.7, false, false, display.arrows);
    }

    dispose() {
        const geometries = new Set();
        const materials = new Set();
        this.group.traverse((object) => {
            if (object.geometry && !this.sharedGeometries.has(object.geometry)) geometries.add(object.geometry);
            if (object.material) materials.add(object.material);
        });
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => {
            if (material.map && !this.sharedTextures.has(material.map)) material.map.dispose();
            material.dispose();
        });
        this.group.removeFromParent();
    }
}
