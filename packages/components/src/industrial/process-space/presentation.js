import * as THREE from 'three';
import { MigrationLine } from '../../animation/MigrationLine/MigrationLine.js';
import { Label3D } from '../../markers/Label3D/Label3D.js';
import { column, cameras, inspection } from './effects.js';
import { processColor } from './config.js';

/** 运行态原生组合：几何只在输入变化时创建，帧更新仅改 uniform/transform。 */
export class ProcessPresentation extends THREE.Group {
    constructor(owner, entities, process, view) {
        super(); this.owner = owner; this.THREE = THREE; this.entities = entities.filter(row => row.position);
        this.process = process; this.view = view; this.effect = view.effect; this.selectedId = view.selectedId;
        this.effects = []; this.hitTargets = []; this.animations = owner.animations; this.animationSeconds = owner.animationSeconds;
        const route = owner.runtime.profile.config.routes.find(row => row.ref === process.routeRefs[0]);
        this.inspectionRoute = route?.points || []; this.routeRef = route?.ref;
        this.checkpointEntityRefs = route?.source?.checkpointEntityRefs || [];
        this.lines = new MigrationLine(owner.scene, { name: `${owner.name}_paths`, timeSource: 'external', interactionMode: 'scene' });
        this.labels = new Label3D(owner.scene, { name: `${owner.name}_labels`, globalConfig: { ...Label3D.templatePresets.business, renderOrder: 100 }, layout: { mode: 'none' }, aggregation: { enabled: view.effect === 'camera', key: 'area', maxExpanded: 6 }, selectedId: view.selectedId, contextKey: `${view.processId}:${view.effect}` });
        this.add(this.lines); this.add(this.lines.componentScene); this.add(this.labels); this.add(this.labels.componentScene);
    }

    colorFor(entity) { return processColor(entity, this.effect, this.selectedId, this.owner.config.palette); }
    material(color, opacity = 1) { return new THREE.MeshBasicMaterial({ color, opacity, transparent: opacity < 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide }); }

    add(object, entityId) {
        object.traverse(child => { child.layers.set(this.owner.config.renderLayer); child.userData.eventEmitter = this.owner.eventEmitter; });
        object.renderOrder = 100;
        if (entityId) object.userData.entityId = entityId;
        return super.add(object);
    }

    async mount() {
        await this.lines.onMounted();
        if (this.disposed) return this;
        await this.labels.onMounted();
        if (this.disposed) return this;
        for (const entity of this.entities) {
            if (this.disposed) return this;
            if (this.effect !== 'camera') await this.lines.addArea({ id: entity.id, preset: 'process', entity, effect: this.effect, color: this.colorFor(entity), layer: this.owner.config.renderLayer });
            if (['inventory', 'comparison'].includes(this.effect)) column(this, entity, this.effect === 'comparison');
            const rules = this.owner.runtime.config.rules.business.spatial?.labelMetrics;
            const feature = this.view.feature || this.effect;
            const metricId = this.view.metricId || (feature === 'quality' ? rules?.qualityByEntity?.[entity.id] || rules?.qualityByProcess?.[entity.processId] : rules?.features?.[feature]);
            const metric = entity.metrics?.find(item => item.id === metricId) || entity.metrics?.[0];
            await this.labels.createLabel({ id: entity.id, label: entity.name, position: { x: entity.position[0], y: entity.position[1], z: entity.position[2] }, config: { useLocalPosition: true }, content: { entity, metric, effect: this.effect } });
        }
        if (this.effect === 'flow') {
            const links = this.view.activeLink ? [[this.view.activeLink.fromId, this.view.activeLink.toId]] : this.process.source?.connections || [];
            for (const [index, [fromId, toId]] of links.entries()) {
                const from = this.entities.find(row => row.id === fromId), to = this.entities.find(row => row.id === toId);
                if (!from || !to) continue;
                const a = new THREE.Vector3(...from.position).add(new THREE.Vector3(0, 15, 0));
                const b = new THREE.Vector3(...to.position).add(new THREE.Vector3(0, 15, 0));
                const mid = a.clone().lerp(b, 0.5); mid.y += Math.min(80, a.distanceTo(b) * 0.18);
                await this.lines.addLine({ id: `${from.id}->${to.id}`, type: 'process', points: [a, mid, b], color: from.issue || to.issue ? this.owner.config.palette.warning : '#63b3ed', phaseIndex: index, startOffsetSeconds: this.animationSeconds, layer: this.owner.config.renderLayer });
            }
        }
        if (this.effect === 'camera') cameras(this);
        if (this.effect === 'inspection' && this.inspectionRoute.length > 1) {
            inspection(this);
            for (const [index, point] of this.inspectionRoute.entries()) await this.labels.createLabel({
                id: `${this.routeRef}:${index}`, label: String(index + 1), position: { x: point[0], y: point[1], z: point[2] },
                config: { ...Label3D.templatePresets.checkpoint, useLocalPosition: true },
                content: { number: index + 1 }, userData: { checkpointIndex: index }
            });
        }
        await this.labels.presentation.aggregate(); this.applySelection(); this.bindPicking();
        this.update(this.owner.animationSeconds); return this;
    }

    bindPicking() {
        this.traverse(child => { child.layers.set(this.owner.config.renderLayer); child.userData.eventEmitter = this.owner.eventEmitter; });
        for (const [id, sprite] of this.labels.labelSprites) {
            const data = this.labels.labelDataMap.get(id);
            if (data?.userData?.checkpointIndex !== undefined) sprite.userData.checkpointIndex = data.userData.checkpointIndex;
        }
        this.owner.scene.eventSystem?.invalidateInteractiveCache?.();
        this.labelIdentity = [...this.labels.labelSprites.values()].map(object => object.uuid).join(',');
    }

    async select(id) {
        this.selectedId = id;
        this.traverse(object => {
            if (object.userData.isLabel3D) return;
            if (object.isInstancedMesh && object.userData.entityIds) {
                object.userData.entityIds.forEach((ref, index) => object.setColorAt(index, new THREE.Color(this.colorFor(this.entities.find(row => row.id === ref)))));
                object.instanceColor.needsUpdate = true;
            } else {
                const entity = this.entities.find(row => row.id === object.userData.entityId);
                if (entity) { object.material?.uniforms?.tint?.value.set(this.colorFor(entity)); object.material?.color?.set(this.colorFor(entity)); }
            }
        });
        await this.labels.selectLabel(id); this.applySelection(); this.bindPicking(); this.update(this.owner.animationSeconds);
    }

    applySelection() {
        for (const item of [...this.children].filter(child => child.userData.selectionOnly)) { item.removeFromParent(); item.geometry?.dispose(); item.material?.dispose(); }
        const entity = this.entities.find(row => row.id === this.selectedId);
        if (!entity) return;
        if (entity.kind === '装置组' && entity.meshNames?.length && this.owner.factory) {
            const box = new THREE.Box3();
            for (const name of entity.meshNames) {
                const mesh = this.owner.factory.getObjectByName(name);
                if (mesh) box.union(new THREE.Box3().setFromObject(mesh));
            }
            if (!box.isEmpty()) {
                const helper = new THREE.Box3Helper(box, new THREE.Color(this.owner.config.palette.selected));
                Object.assign(helper.material, { depthTest: false, depthWrite: false, transparent: true, opacity: 0.55 });
                helper.userData.selectionOnly = true; this.add(helper);
            }
        }
        if (entity.cameraIndexCode) {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(22, 52, 4, 1, true), this.material(this.owner.config.palette.selected, 0.08));
            cone.rotation.x = -Math.PI / 2; cone.position.fromArray(entity.position).add(new THREE.Vector3(0, 0, 26));
            cone.userData.selectionOnly = true; this.add(cone);
        }
    }

    update(seconds) {
        const animate = this.owner.animations || this.owner.externalTime !== null;
        if (animate) this.lines.setAnimationTime(seconds);
        for (const effect of animate ? this.effects : []) {
            if (effect.type === 'reveal') {
                const progress = 1 - (1 - Math.min(1, Math.max(0, seconds * 1000 - effect.start) / 800)) ** 3;
                effect.mesh.scale.y = Math.max(0.01, progress); effect.mesh.position.y = 8 + effect.height * progress / 2; effect.cap.position.y = 8 + effect.height * progress;
            } else if (effect.type === 'flow') {
                const progress = ((seconds / 5.5 + effect.offset) % 1 + 1) % 1;
                effect.mesh.position.copy(effect.curve.getPoint(progress));
                effect.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), effect.curve.getTangent(progress));
            }
        }
        this.labels.visible = this.owner.config.labels; this.labels.onUpdate(0);
        for (const sprite of this.labels.labelSprites.values()) {
            const leader = sprite.userData.presentation?.leader;
            if (leader) leader.renderOrder = 100;
        }
        if (this.labelIdentity !== [...this.labels.labelSprites.values()].map(object => object.uuid).join(',')) this.bindPicking();
    }

    getInteractiveObjects() {
        return [...this.hitTargets, ...[...this.lines.areaBlocks.values()].flatMap(object => object.userData.hitTargets || []), ...this.labels.labelSprites.values()].filter(object => object.visible);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.lines.onDispose(); this.labels.onDispose();
        this.lines.removeFromParent(); this.labels.removeFromParent();
        this.traverse(object => { object.geometry?.dispose(); if (Array.isArray(object.material)) object.material.forEach(material => material.dispose()); else object.material?.dispose?.(); if (object.isInstancedMesh) object.dispose(); });
        this.clear(); this.removeFromParent();
        super.dispose();
    }
}
