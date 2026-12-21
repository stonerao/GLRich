import * as THREE from 'three';
import { disposeVisual } from './resources.js';
import { flowCamera } from './layout.js';
import { createNodeVisual } from './visuals.js';
import { createFlowRoute } from './routes.js';
import { FlowCargo } from './cargo.js';
import { ProductDispatch } from './dispatch.js';
import { flowShot, stageCamera } from './shots.js';
import { createStepTexture, createProductionLabel, updateProductionLabel, setLabelPixelSize } from './labels.js';
import { productionContent } from './content.js';

export class ProductionPresentation {
    constructor(owner) {
        this.owner = owner;
        this.config = owner.config;
        this.profile = owner.runtime.profile;
        this.componentScene = owner.componentScene;
    }

    onMounted() {
        const { camera, controls, renderer } = this.owner.render;
        this.saved = this.owner.savedCamera;
        controls.enableDamping = false;
        controls.autoRotate = false;
        controls.enabled = false;
        controls.update();
        camera.fov = this.config.camera.fov;
        camera.near = this.config.camera.near;
        camera.layers.enable(this.config.renderLayer);
        camera.updateProjectionMatrix();
        renderer.toneMappingExposure = this.saved.exposure * this.config.camera.exposureFactor;
        this.owner.invalidate();
        this.reducedMotion = this.owner.reducedMotion;
        this.playing = false;
        this.mode = this.config.viewMode;
        this.display = { ...this.config.display };
        this.selectedLink = '';
        this.followNotice = '';
        this.time = 0;
        this.flowTime = { value: 0 };
        this.viewport = renderer.getSize(new THREE.Vector2());
        this.flags = { ...this.config.branches };
        this.layout = this.owner.layout;
        this.cardTexture = createStepTexture();
        this.nodes = new Map();
        this.layout.nodes.forEach((node, id) => {
            const visual = createNodeVisual(node, this.flowTime, this.profile.flowColors, this.config.renderLayer, this.config.fontFamily);
            this.componentScene.add(visual.group);
            this.nodes.set(id, { ...node, ...visual });
        });
        this.links = this.layout.links.map((definition) => {
            const route = createFlowRoute(definition, this.flowTime, this.viewport, this.profile.flowColors);
            const cargo = new FlowCargo(definition, this.profile.flowMaterials);
            const label = createProductionLabel(this.profile.flowMaterials[definition.materialId].name, this.profile.flowColors[definition.kind], '→', this.config.fontFamily);
            definition.path.sample(definition.path.length * 0.5, label.position);
            label.position.y += 9;
            label.userData.flowLink = definition.id;
            this.componentScene.add(route.group, cargo.group, label);
            return { ...definition, route, cargo, label };
        });
        this.dispatch = new ProductDispatch(this.owner.vehicleModel, this.flowTime, this.viewport, this.profile, this.config.dispatch, this.config.fontFamily);
        this.componentScene.add(this.dispatch.group);
        this.componentScene.traverse((object) => object.layers.set(this.config.renderLayer));
        this.componentScene.name = 'yhl-production-flow';
        this.lastPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
        this.lastQuaternion = new THREE.Quaternion();
        this.lastProjection = new THREE.Matrix4();
        this.screen = new THREE.Vector3();
        this.ray = new THREE.Raycaster();
        this.ndc = new THREE.Vector2();
        this.followPoint = new THREE.Vector3();
        this.followDirection = new THREE.Vector3();
        this.followView = new THREE.Vector3();
        this.followTarget = new THREE.Vector3();
        this.canvas = renderer.domElement;
        this.down = (event) => { this.pointer = [event.clientX, event.clientY]; };
        this.pointerUp = (event) => this.pick(event);
        this.cancel = () => { this.pointer = null; };
        this.manual = () => {
            if (this.following) this.stopFollowing(false);
            if (this.mode === 'story') this.setPlaying(false);
        };
        this.keyDown = (event) => {
            if (event.defaultPrevented || !this.owner.scene.eventSystem?.isKeyboardFocused(event)
                || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable) return;
            if (event.target.tagName === 'BUTTON') return;
            if (event.code === 'Space') { event.preventDefault(); this.setPlaying(!this.playing); }
            if (event.code === 'ArrowRight') { event.preventDefault(); this.step(1); }
            if (event.code === 'ArrowLeft') { event.preventDefault(); this.step(-1); }
        };
        this.canvas.addEventListener('pointerdown', this.down);
        window.addEventListener('pointerup', this.pointerUp);
        window.addEventListener('pointercancel', this.cancel);
        window.addEventListener('keydown', this.keyDown);
        controls.addEventListener('start', this.manual);
        this.present(true);
    }

    setPlaying(value) {
        return this.owner.setPlaying(value).catch(error => this.owner.reportError(error));
    }

    toView(value) { return { position: new THREE.Vector3(...value.position), target: new THREE.Vector3(...value.target) }; }

    seek(seconds) {
        this.stopFollowing(false);
        this.selectedLink = '';
        this.selectedCargo = null;
        this.followNotice = '';
        this.mode = 'story';
        return this.owner.seek(seconds).catch(error => this.owner.reportError(error));
    }

    select(index) {
        this.seek(this.profile.chapterStart(index) + 0.2);
    }

    step(direction) {
        const index = this.profile.sampleFlow(this.time).index;
        this.select(THREE.MathUtils.clamp(index + direction, 0, this.profile.productionStages.length - 1));
    }

    toggleBranch(id, enabled) {
        this.flags[id] = enabled;
        const selected = this.links.find((link) => link.id === this.selectedLink);
        if (selected?.kind === id && !enabled) this.clearSelection();
        this.present();
    }

    setMode(mode) {
        this.stopFollowing(false);
        this.mode = mode;
        this.clearSelection();
        this.present(true);
    }

    setDisplay(key, enabled) {
        this.display[key] = enabled;
        if (key === 'cargo' && !enabled) this.stopFollowing();
        this.present();
    }

    selectLink(id, slot = null) {
        if (this.following && this.selectedLink !== id) this.stopFollowing();
        this.selectedLink = id;
        this.selectedCargo = slot;
        this.followNotice = '';
        this.present();
    }

    clearSelection() {
        this.stopFollowing();
        this.selectedLink = '';
        this.selectedCargo = null;
        this.followNotice = '';
        this.present();
    }

    followCargo() {
        const link = this.links.find((item) => item.id === this.selectedLink);
        if (!link || !this.display.cargo || this.following) return;
        const { camera, controls } = this.owner.render;
        this.following = { link, slot: this.selectedCargo ?? 0, position: camera.position.clone(), target: controls.target.clone() };
        this.followNotice = '';
        this.transition = null;
        controls.enabled = true;
        controls.enableDamping = false;
        this.publish();
    }

    stopFollowing(restore = true) {
        if (!this.following) return;
        const previous = this.following;
        this.following = null;
        if (restore) {
            this.owner.render.camera.position.copy(previous.position);
            this.owner.render.controls.target.copy(previous.target);
            this.owner.render.controls.update();
        }
        this.owner.render.controls.enabled = this.mode === 'overview' || !this.playing;
        this.owner.render.controls.enableDamping = (this.mode === 'overview' || !this.playing) && this.saved.damping;
        this.publish();
    }

    setDetailsExpanded(value) {
        this.detailsExpanded = value;
        this.labelsDirty = true;
        this.publish();
    }

    refreshLabels() {
        this.nodes.forEach(node => {
            const data = node.label.userData.currentStep ? this.currentData : null;
            node.label.userData.labelKey = undefined;
            updateProductionLabel(node.label, data, this.cardTexture);
        });
        for (const label of [...this.links.map(link => link.label), this.dispatch.label]) {
            label.userData.labelKey = undefined;
            updateProductionLabel(label);
        }
        this.labelsDirty = true;
    }

    frame() {
        const frame = this.profile.sampleFlow(this.time);
        if (this.mode === 'overview') return { ...frame, phase: 'overview', index: -1, branch: '' };
        if (frame.branch && !this.flags[frame.branch]) frame.branch = '';
        return frame;
    }

    present(force = false) {
        const frame = this.frame();
        const data = this.profile.productionData(frame);
        this.currentData = data ? { ...data, chapterCount: this.profile.chapterCount } : null;
        const key = `${frame.phase}:${frame.index}:${frame.branch}:${flowShot(frame)}`;
        const changed = this.frameKey !== key;
        this.frameKey = key;
        this.labelsDirty = true;
        if ((force || changed) && !this.following) {
            let view;
            if (frame.phase === 'overview') view = this.toView(this.config.camera.opening);
            else if (frame.phase === 'complete') view = this.toView(this.config.camera.closing);
            else if (frame.branch) {
                const branch = this.profile.flowBranches.find((item) => item.id === frame.branch);
                const bounds = branch.nodes.reduce((box, id) => box.union(this.nodes.get(id).bounds), new THREE.Box3());
                view = flowCamera(bounds, [-0.8, 1.2, -1]);
            } else {
                const stage = this.layout.stages[frame.index];
                view = stageCamera(stage, frame, this.links, this.config.camera.productShots);
            }
            this.focus(view);
        }
        this.updatePresentation(frame);
        this.publish(frame);
    }

    focus(view) {
        const { camera, controls } = this.owner.render;
        controls.enabled = false;
        controls.enableDamping = false;
        controls.update();
        const position = view.position.clone().sub(view.target).multiplyScalar(1 / Math.min(1, camera.aspect)).add(view.target);
        this.transition = { from: camera.position.clone(), fromTarget: controls.target.clone(), target: view.target, position, elapsed: 0 };
        if (this.reducedMotion) this.updateCamera(2);
    }

    updateCamera(delta) {
        if (!this.transition) return;
        const transition = this.transition;
        transition.elapsed += delta;
        const progress = Math.min(1, transition.elapsed / 1.8);
        const eased = progress * progress * (3 - 2 * progress);
        const { camera, controls } = this.owner.render;
        // 切换时先抬高机位，再落到装置上方，避免低空穿过中间厂房。
        camera.position.lerpVectors(transition.from, transition.position, eased);
        camera.position.y += Math.sin(progress * Math.PI) * Math.min(100, transition.from.distanceTo(transition.position) * 0.14);
        controls.target.lerpVectors(transition.fromTarget, transition.target, eased);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        if (progress >= 1) {
            this.transition = null;
            controls.enabled = this.mode === 'overview' || !this.playing;
            controls.enableDamping = (this.mode === 'overview' || !this.playing) && this.saved.damping;
        }
    }

    updatePresentation(frame) {
        const panorama = frame.phase !== 'chapter';
        const activeNodes = new Set(frame.branch
            ? this.profile.flowBranches.find((item) => item.id === frame.branch).nodes
            : panorama ? [] : this.profile.productionStages[frame.index].nodes);
        const selected = this.links.find((link) => link.id === this.selectedLink);
        if (selected) { activeNodes.add(selected.from); activeNodes.add(selected.to); }
        const cardNode = this.currentData ? frame.branch
            ? this.profile.flowBranches.find((item) => item.id === frame.branch).nodes[0]
            : this.profile.productionStages[frame.index].nodes.at(-1) : '';
        this.nodes.forEach((node) => {
            const active = activeNodes.has(node.id);
            node.group.visible = !node.kind || this.flags[node.kind];
            node.highlight.visible = active;
            node.outline.visible = active || panorama && !node.kind;
            node.outline.material.opacity = active ? 0.9 : 0.22;
            node.marker.material.opacity = active ? 1 : 0.45;
            node.active = active;
            node.processing.material.uniforms.activity.value = active ? 1 : panorama ? 0.35 : 0;
            updateProductionLabel(node.label, node.id === cardNode ? this.currentData : null, this.cardTexture);
        });
        this.links.forEach((link) => {
            const { kind, stage, route, cargo } = link;
            const isSelected = link.id === this.selectedLink;
            route.group.visible = kind === 'main' || this.flags[kind];
            cargo.group.visible = route.group.visible && this.display.cargo && (!this.selectedLink || isSelected);
            const active = kind === 'main' ? stage === frame.index || stage === frame.index + 1 : kind === frame.branch;
            let opacity = active ? 1 : panorama ? kind === 'main' ? 0.96 : 0.48 : 0.23;
            if (this.selectedLink) opacity = isSelected ? 1 : 0.24;
            route.present(opacity, active, isSelected, this.display.arrows);
            cargo.mesh.material.color.set(cargo.definition.color).multiplyScalar(opacity < 0.3 ? 0.55 : 1);
            link.active = active;
        });
        this.dispatch.update(this.flowTime.value, panorama || frame.index >= this.profile.chapterCount - 1, this.display);
        this.labelsDirty = true;
    }

    updateLabels(frame) {
        const { camera, renderer } = this.owner.render;
        const widthBefore = this.viewport.x;
        const heightBefore = this.viewport.y;
        renderer.getSize(this.viewport);
        const changed = !this.lastPosition.equals(camera.position) || !this.lastQuaternion.equals(camera.quaternion)
            || !this.lastProjection.equals(camera.projectionMatrix)
            || this.viewport.x !== widthBefore || this.viewport.y !== heightBefore;
        if (!changed && !this.labelsDirty) return;
        const panorama = frame.phase !== 'chapter';
        const candidates = !this.display.names || this.viewport.x < 800 && this.detailsExpanded ? [] : [...this.nodes.values()].filter((node) => node.group.visible
            && (node.active || panorama && ['ore', 'digestion', 'precipitation', 'calcination', 'product'].includes(node.id)
                || !panorama && !node.kind && Math.abs(node.stage - frame.index) <= 1));
        candidates.sort((a, b) => Number(b.label.userData.currentStep) - Number(a.label.userData.currentStep)
            || Number(b.active) - Number(a.active) || a.anchor.distanceToSquared(camera.position) - b.anchor.distanceToSquared(camera.position));
        this.nodes.forEach((node) => { node.label.visible = false; node.pin.visible = false; });
        const occupied = [];
        candidates.forEach((node) => {
            setLabelPixelSize(node.label, camera, this.viewport);
            const [width, height] = node.label.userData.pixelSize;
            this.screen.copy(node.label.position).project(camera);
            const x = (this.screen.x + 1) * this.viewport.x / 2;
            const y = (1 - this.screen.y) * this.viewport.y / 2;
            const current = node.label.userData.currentStep;
            const left = current ? THREE.MathUtils.clamp(x - width - 24, 14, this.viewport.x - width - 14) : x - width / 2;
            const top = current ? THREE.MathUtils.clamp(y - height * 0.45, this.viewport.x < 800 ? 310 : 90, Math.max(310, this.viewport.y - height - 185)) : y - height;
            node.label.center.set((x - left) / width, (top - y + height) / height);
            const rect = { left: left - 6, right: left + width + 6, top: top - 6, bottom: top + height + 6 };
            if (this.screen.z < -1 || this.screen.z > 1 || !current && (rect.left < 8 || rect.right > this.viewport.x - 8 || rect.top < 70 || rect.bottom > this.viewport.y - 150)
                || occupied.some((box) => rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top)) return;
            occupied.push(rect);
            node.label.userData.screenRect = { left, top, width, height };
            node.label.visible = true;
            node.pin.visible = true;
        });
        this.links.forEach((link) => { link.label.visible = false; });
        this.dispatch.label.visible = this.dispatch.group.visible && this.display.names && !(this.viewport.x < 800 && this.detailsExpanded);
        if (this.dispatch.label.visible) setLabelPixelSize(this.dispatch.label, camera, this.viewport);
        if (this.display.names && !(this.viewport.x < 800 && this.detailsExpanded)) {
            const materialLabels = this.links.filter((link) => link.route.group.visible && (link.id === this.selectedLink || !this.selectedLink && (link.active || panorama && link.kind === 'main')));
            materialLabels.sort((a, b) => Number(b.id === this.selectedLink) - Number(a.id === this.selectedLink));
            let count = 0;
            for (const link of materialLabels) {
                if (count >= 5) break;
                setLabelPixelSize(link.label, camera, this.viewport);
                this.screen.copy(link.label.position).project(camera);
                const [width, height] = link.label.userData.pixelSize;
                const x = (this.screen.x + 1) * this.viewport.x / 2;
                const y = (1 - this.screen.y) * this.viewport.y / 2;
                const rect = { left: x - width / 2 - 6, right: x + width / 2 + 6, top: y - height - 6, bottom: y + 6 };
                if (this.screen.z < -1 || this.screen.z > 1 || rect.left < 12 || rect.right > this.viewport.x - 12 || rect.top < 150 || rect.bottom > this.viewport.y - 200
                    || occupied.some((box) => rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top)) continue;
                occupied.push(rect);
                link.label.visible = true;
                count++;
            }
        }
        this.lastPosition.copy(camera.position);
        this.lastQuaternion.copy(camera.quaternion);
        this.lastProjection.copy(camera.projectionMatrix);
        this.labelsDirty = false;
    }

    publish(frame = this.frame()) {
        const link = this.links.find((item) => item.id === this.selectedLink);
        const selection = link ? { id: link.id, from: this.nodes.get(link.from).name, to: this.nodes.get(link.to).name,
            material: this.profile.flowMaterials[link.materialId], branch: link.kind, cargo: this.selectedCargo !== null,
            slot: (this.selectedCargo ?? 0) + 1 } : null;
        this.owner.publish({ ...frame, playing: this.playing, flags: { ...this.flags }, data: this.currentData,
            content: productionContent(frame, this.currentData, this.profile.chapterCount),
            mode: this.mode, display: { ...this.display }, selection, following: Boolean(this.following), followNotice: this.followNotice,
            detailsExpanded: Boolean(this.detailsExpanded), shipping: this.dispatch.status });
    }

    render(snapshot, delta, playbackCommand = false) {
        this.time = snapshot.production.seconds;
        const playing = snapshot.production.playing;
        const playbackChanged = playing !== this.playing || playbackCommand;
        if (playbackChanged) {
            this.playing = playing;
            if (!playing) this.transition = null;
            this.owner.render.controls.enabled = this.mode === 'overview' || !playing;
            this.owner.render.controls.enableDamping = (this.mode === 'overview' || !playing) && this.saved.damping;
        }
        this.flowTime.value = this.time;
        const frame = this.frame();
        const key = `${frame.phase}:${frame.index}:${frame.branch}:${flowShot(frame)}`;
        if (playbackChanged || key !== this.frameKey) this.present(playbackChanged && playing && this.mode === 'story');
        this.updateCamera(delta);
        this.updateFollow(delta);
        this.updateLabels(frame);
        this.nodes.forEach(node => { node.pin.material.resolution.copy(this.viewport); node.outline.material.resolution.copy(this.viewport); });
        this.links.forEach(({ cargo }) => {
            if (cargo.group.visible) cargo.update(this.flowTime.value, this.owner.render.camera, this.viewport);
        });
        this.dispatch.update(this.flowTime.value, frame.phase !== 'chapter' || frame.index >= this.profile.chapterCount - 1, this.display);
        this.lastPublish = (this.lastPublish || 0) + delta;
        if (this.lastPublish >= 0.1) { this.publish(frame); this.lastPublish = 0; }
    }

    updateFollow(delta) {
        if (!this.following) return;
        const { link, slot, lastDistance } = this.following;
        const distance = link.cargo.sample(slot, this.flowTime.value, this.followPoint, this.followDirection);
        if (lastDistance !== undefined && distance < lastDistance - link.path.length * 0.5) {
            const { position, target } = this.following;
            this.following = null;
            this.followNotice = `物料已进入${this.nodes.get(link.to).name}`;
            this.focus({ position, target });
            this.publish();
            return;
        }
        this.following.lastDistance = distance;
        this.followTarget.copy(this.followPoint).addScaledVector(this.followDirection, 14);
        this.followView.copy(this.followPoint).addScaledVector(this.followDirection, -55);
        this.followView.x += 24;
        this.followView.y = Math.max(76, this.followView.y + 32);
        const { camera, controls } = this.owner.render;
        const smoothing = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 4);
        camera.position.lerp(this.followView, smoothing);
        controls.target.lerp(this.followTarget, smoothing);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
    }

    pick(event) {
        const start = this.pointer;
        this.pointer = null;
        if (!start || event.target !== this.canvas || event.button !== 0 || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
        const rect = this.canvas.getBoundingClientRect();
        this.ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
        this.ray.layers.set(this.config.renderLayer);
        this.ray.setFromCamera(this.ndc, this.owner.render.camera);
        const targets = [...this.nodes.values()].filter((node) => node.group.visible).flatMap((node) => [node.marker, ...(node.label.visible ? [node.label] : [])]);
        this.links.forEach((link) => {
            if (link.cargo.group.visible) targets.push(link.cargo.mesh);
            if (link.label.visible) targets.push(link.label);
        });
        const hit = this.ray.intersectObjects(targets, false)[0];
        if (!hit) {
            const point = new THREE.Vector2(event.clientX - rect.left, event.clientY - rect.top);
            const startPoint = new THREE.Vector2();
            const endPoint = new THREE.Vector2();
            const segment = new THREE.Vector2();
            let nearest = 10;
            let selected;
            this.links.filter((link) => link.route.group.visible).forEach((link) => {
                for (let index = 1; index < link.path.samples.length; index++) {
                    this.screen.copy(link.path.samples[index - 1]).project(this.owner.render.camera);
                    if (this.screen.z < -1 || this.screen.z > 1) continue;
                    startPoint.set((this.screen.x + 1) * rect.width / 2, (1 - this.screen.y) * rect.height / 2);
                    this.screen.copy(link.path.samples[index]).project(this.owner.render.camera);
                    endPoint.set((this.screen.x + 1) * rect.width / 2, (1 - this.screen.y) * rect.height / 2);
                    segment.subVectors(endPoint, startPoint);
                    const fraction = THREE.MathUtils.clamp(point.clone().sub(startPoint).dot(segment) / Math.max(segment.lengthSq(), 0.001), 0, 1);
                    const distance = point.distanceTo(startPoint.addScaledVector(segment, fraction));
                    if (distance < nearest) { nearest = distance; selected = link.id; }
                }
            });
            if (selected) this.selectLink(selected);
            return;
        }
        if (hit.object.userData.flowLink) {
            this.selectLink(hit.object.userData.flowLink, hit.instanceId !== undefined ? Math.floor(hit.instanceId / hit.object.userData.cargoParts) : null);
            return;
        }
        const node = this.nodes.get(hit.object.userData.flowNode);
        if (hit.object.isSprite && hit.object.userData.currentStep) return;
        if (node.kind && node.kind !== 'utility') this.seek(this.profile.chapterStart(node.stage) + 8);
        else this.select(node.stage);
    }

    onDispose() {
        const { camera, controls, renderer } = this.owner.render;
        this.canvas?.removeEventListener('pointerdown', this.down);
        if (this.pointerUp) window.removeEventListener('pointerup', this.pointerUp);
        if (this.cancel) window.removeEventListener('pointercancel', this.cancel);
        if (this.keyDown) window.removeEventListener('keydown', this.keyDown);
        if (this.manual) controls.removeEventListener('start', this.manual);
        this.nodes?.forEach((node) => {
            updateProductionLabel(node.label);
            // 高亮外壳借用厂区几何，销毁时只释放自己的材质。
            node.highlight.removeFromParent();
            node.highlightMaterial.dispose();
        });
        this.dispatch?.dispose();
        disposeVisual(this.componentScene);
        this.cardTexture?.dispose();
        this.componentScene.clear();
        camera.position.copy(this.saved.position);
        camera.quaternion.copy(this.saved.quaternion);
        camera.fov = this.saved.fov;
        camera.near = this.saved.near;
        camera.layers.mask = this.saved.layers;
        camera.updateProjectionMatrix();
        controls.target.copy(this.saved.target);
        controls.enabled = this.saved.enabled;
        controls.enableDamping = this.saved.damping;
        controls.autoRotate = this.saved.autoRotate;
        controls.update();
        camera.updateMatrixWorld();
        renderer.toneMappingExposure = this.saved.exposure;
        this.owner.invalidate();
    }
}
