import * as THREE from 'three';

const slots = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [-1, -1], [1, -1]];
const overlaps = (a, b, gap) => a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;

class OccupiedRects {
    constructor(gap) { this.gap = gap; this.cells = new Map(); }

    *keys(rect, padding = 0) {
        const left = Math.floor((rect.left - padding) / 128), right = Math.floor((rect.right + padding) / 128);
        const top = Math.floor((rect.top - padding) / 128), bottom = Math.floor((rect.bottom + padding) / 128);
        for (let x = left; x <= right; x++) {
            for (let y = top; y <= bottom; y++) yield `${x}:${y}`;
        }
    }

    intersects(rect) {
        for (const key of this.keys(rect, this.gap)) {
            if (this.cells.get(key)?.some(other => overlaps(rect, other, this.gap))) return true;
        }
        return false;
    }

    add(rect) {
        for (const key of this.keys(rect)) {
            const bucket = this.cells.get(key) || [];
            bucket.push(rect);
            this.cells.set(key, bucket);
        }
    }
}
const categoryMatches = (type, category) => type === category || category === 'person' && type === 'cluster' || category === 'inspection' && ['drone', 'robot'].includes(type);
const sceneLayouts = new WeakMap();

function addPanelOcclusions(occupied, canvas, rect) {
    if (!rect?.width || !rect.height) return false;
    const scene = canvas.closest?.('[data-w3d-label-scene]');
    const scope = scene?.closest('[data-w3d-label-scope]');
    if (!scope) return false;
    let added = false;
    // 测量缩放后的面板，与 WebGL 标签使用同一套 CSS 像素坐标。
    for (const panel of scope.querySelectorAll('[data-w3d-label-occlusion]')) {
        if (panel.dataset.w3dLabelOcclusion !== scene.dataset.w3dLabelScene ||
            panel.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
        const bounds = panel.getBoundingClientRect();
        const obstacle = {
            left: Math.max(rect.left, bounds.left) - rect.left,
            right: Math.min(rect.right, bounds.right) - rect.left,
            top: Math.max(rect.top, bounds.top) - rect.top,
            bottom: Math.min(rect.bottom, bounds.bottom) - rect.top
        };
        if (obstacle.right <= obstacle.left || obstacle.bottom <= obstacle.top) continue;
        occupied.add(obstacle);
        added = true;
    }
    return added;
}

/** CSS 像素与相机投影矩阵换算，不使用 drawingBuffer 或重复乘 DPR。 */
export function applyPixelSize(object, camera, width, height, viewport, depth, parentScale) {
    const projection = camera.projectionMatrix.elements;
    const distance = object.isSprite || !camera.isPerspectiveCamera ? 1 : depth;
    object.scale.set(2 * width * distance / (viewport.width * projection[0] * parentScale.x), 2 * height * distance / (viewport.height * projection[5] * parentScale.y), 1);
}

export class LabelLayout {
    constructor(owner) {
        this.owner = owner; this.hidden = new Set(); this.allowed = null; this.clusters = new Set();
        this.world = new THREE.Vector3(); this.point = new THREE.Vector3(); this.parentScale = new THREE.Vector3();
        this.state = []; this.fontState = 'loading'; this.disposed = false;
        this.peers = sceneLayouts.get(owner.scene) || new Set();
        this.peers.add(this);
        sceneLayouts.set(owner.scene, this.peers);
    }

    async aggregate() {
        const owner = this.owner;
        const hiddenClusters = new Set([...this.clusters].filter(id => this.hidden.has(id)));
        for (const id of this.clusters) owner.removeLabel(id);
        this.clusters.clear(); this.allowed = null;
        const { aggregation, selectedId, expandedArea } = owner.config;
        if (!aggregation.enabled) return;
        const groups = new Map();
        for (const row of owner.labelDataMap.values()) {
            const area = String(row[aggregation.key] ?? row.content?.entity?.[aggregation.key] ?? '');
            if (!groups.has(area)) groups.set(area, []);
            groups.get(area).push(row);
        }
        this.allowed = new Set(); const creations = [];
        for (const [area, members] of groups) {
            if (!area || members.length === 1 || area === expandedArea || members.some(row => row.id === selectedId)) {
                const entries = !area ? members : [...members].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId)).slice(0, aggregation.maxExpanded);
                entries.forEach(row => this.allowed.add(row.id)); continue;
            }
            const id = `cluster-${area}`;
            if (owner.labelDataMap.has(id)) throw new Error(`聚合标签 ID 与实体重复: ${id}`);
            const position = { x: 0, y: 0, z: 0 };
            members.forEach(row => { for (const axis of ['x', 'y', 'z']) position[axis] += row.position[axis] / members.length; });
            const first = members[0], entity = { ...first.content?.entity, id, name: area, area, clusterCount: members.length, clusterArea: area };
            if ((first.config?.template || owner.globalConfig.template) === 'operations') Object.assign(entity, {
                type: 'cluster', count: members.length, issues: members.filter(row => row.content?.entity?.issue).length,
                disconnected: members.filter(row => row.content?.entity?.offline).length, status: '人员聚合', color: '#86dcd7'
            });
            const cluster = { ...first, id, label: area, position, config: { ...first.config, backgroundImage: null }, content: { ...first.content, entity }, userData: { clusterArea: area, memberIds: members.map(row => row.id) } };
            // 聚合卡由 Canvas 直接生成，先完成成员登记，再交还异步控制，避免字体回执交错生成同名聚合。
            creations.push(owner.createLabel(cluster));
            owner.labelDataMap.delete(id); this.clusters.add(id); this.allowed.add(id);
            if (hiddenClusters.has(id)) this.hidden.add(id);
        }
        await Promise.all(creations);
    }

    update() {
        const owner = this.owner, camera = owner.scene.camera?.instance || owner.scene.camera;
        if (!camera?.projectionMatrix) return;
        const renderer = owner.scene.renderer?.instance, canvas = renderer?.domElement;
        const rect = canvas?.getBoundingClientRect?.();
        const logicalSize = renderer?.getSize?.(new THREE.Vector2());
        const viewport = { width: rect?.width || canvas?.clientWidth || logicalSize?.x || 1, height: rect?.height || canvas?.clientHeight || logicalSize?.y || 1 };
        camera.updateMatrixWorld();
        const { layout } = owner.config, bounds = layout.bounds || { left: 0, right: viewport.width, top: 0, bottom: viewport.height };
        const overview = layout.mode === 'operations' && layout.category === 'all';
        const cards = [], occupied = new OccupiedRects(layout.gap), next = [];
        const hasPanels = layout.mode === 'operations' && addPanelOcclusions(occupied, canvas, rect);
        this.viewport = viewport;
        if (overview) {
            for (const peer of this.peers) {
                if (peer === this || peer.viewport?.width !== viewport.width || peer.viewport?.height !== viewport.height) continue;
                for (const item of peer.state) {
                    const object = peer.owner.labelSprites.get(item.id);
                    if (!item.rect || !object?.visible) continue;
                    let visible = true;
                    for (let parent = object.parent; parent && visible; parent = parent.parent) visible = parent.visible;
                    if (visible) occupied.add(item.rect);
                }
            }
        }
        for (const [id, object] of owner.labelSprites) {
            const meta = object.userData.presentation, config = meta.config, leader = meta.leader;
            object.position.copy(meta.anchor); object.material.map.repeat.set(1, 1); object.material.map.offset.set(0, 0);
            object.userData.screenRect = null;
            if (leader) leader.visible = false;
            object.visible = !this.hidden.has(id) && (!this.allowed || this.allowed.has(id));
            for (let parent = object.parent; parent && object.visible; parent = parent.parent) if (!parent.visible) object.visible = false;
            if (!object.visible) continue;
            object.updateWorldMatrix(true, false); object.getWorldPosition(this.world);
            const depth = -this.point.copy(this.world).applyMatrix4(camera.matrixWorldInverse).z;
            this.point.copy(this.world).project(camera);
            const focused = layout.mode === 'avoid' || layout.mode === 'operations' && categoryMatches(meta.entity.type, layout.category);
            const screen = config.sizeMode === 'screen';
            object.material.depthTest = focused ? false : config.depthTest;
            if (leader) leader.material.depthTest = object.material.depthTest;
            object.parent?.getWorldScale(this.parentScale); if (!object.parent) this.parentScale.set(1, 1, 1);
            const width = config.pixelWidth || meta.width, height = config.pixelHeight || meta.height;
            const distanceScale = layout.mode === 'operations' && layout.spatialDistanceScale && !focused && meta.priority !== 3 ? THREE.MathUtils.clamp(550 / depth, 0.7, 1) : 1;
            if (screen) applyPixelSize(object, camera, width * distanceScale, height * distanceScale, viewport, depth, this.parentScale);
            if (object.isMesh && config.billboard) {
                object.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()));
                if (object.parent) object.quaternion.premultiply(object.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
            }
            if (!screen && layout.mode === 'none') { if (leader) leader.visible = true; continue; }
            if (this.point.z < -1 || this.point.z > 1 || Math.abs(this.point.x) > 1 || Math.abs(this.point.y) > 1 || depth <= 0) { object.visible = false; continue; }
            const x = (this.point.x + 1) * viewport.width / 2, y = (1 - this.point.y) * viewport.height / 2;
            if ((!focused && !overview) || !screen) { if (leader) leader.visible = config.template === 'business'; next.push({ id, mode: 'spatial', x, y }); continue; }
            if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) { object.visible = false; continue; }
            cards.push({ id, object, meta, leader, x, y, depth, width: width * distanceScale, height: height * distanceScale });
        }
        cards.sort((a, b) => Number(b.id === owner.config.selectedId) - Number(a.id === owner.config.selectedId)
            || b.meta.priority - a.meta.priority || a.id.localeCompare(b.id));
        for (const card of cards) {
            const { object, meta, leader } = card; let placed;
            for (const [column, row] of slots) {
                const x = THREE.MathUtils.clamp(card.x + column * (card.width + layout.gap), bounds.left + card.width / 2, bounds.right - card.width / 2);
                const bottom = card.y - layout.gap - row * (card.height + layout.gap);
                const candidate = { left: x - card.width / 2, right: x + card.width / 2, top: bottom - card.height, bottom };
                if (Math.hypot(x - card.x, bottom - card.y) > layout.maxOffset || candidate.left < bounds.left || candidate.right > bounds.right || candidate.top < bounds.top || candidate.bottom > bounds.bottom || occupied.intersects(candidate)) continue;
                placed = candidate; break;
            }
            let mode = overview ? 'overview' : 'focused';
            if (!placed) {
                if (overview || hasPanels) { object.visible = false; continue; }
                const height = Math.min(card.height, 30); mode = 'compact-fallback';
                object.material.map.repeat.y = height / card.height; object.material.map.offset.y = 1 - height / card.height;
                object.scale.y *= height / card.height;
                placed = { left: card.x - card.width / 2, right: card.x + card.width / 2, top: card.y - height, bottom: card.y };
            } else {
                const x = (placed.left + placed.right) / 2;
                this.point.set(x / viewport.width * 2 - 1, 1 - placed.bottom / viewport.height * 2, this.world.copy(meta.anchor).applyMatrix4(object.parent?.matrixWorld || new THREE.Matrix4()).project(camera).z).unproject(camera);
                object.position.copy(object.parent ? object.parent.worldToLocal(this.point) : this.point);
                if (leader) {
                    this.point.copy(object.position);
                    if (placed.top > card.y) {
                        object.getWorldPosition(this.world); this.world.project(camera);
                        this.point.set(x / viewport.width * 2 - 1, 1 - placed.top / viewport.height * 2, this.world.z).unproject(camera);
                        if (object.parent) object.parent.worldToLocal(this.point);
                    }
                    leader.geometry.attributes.position.setXYZ(1, this.point.x, this.point.y, this.point.z); leader.geometry.attributes.position.needsUpdate = true; leader.visible = true;
                }
            }
            occupied.add(placed); object.userData.screenRect = placed;
            next.push({ id: card.id, mode, rect: placed, priority: meta.priority });
            object.userData.layout = mode;
        }
        this.state = next;
        const status = this.status(), key = JSON.stringify(status);
        if (key !== this.lastKey) { this.lastKey = key; owner.emit('layoutChanged', status); owner.invalidateLabels(); }
    }

    status() { return { ready: this.fontState === 'ready', fonts: this.fontState, error: this.error || null, selectedId: this.owner.config.selectedId, expandedArea: this.owner.config.expandedArea, labels: this.owner.labelDataMap.size, clusters: this.clusters.size, visibleIds: [...this.owner.labelSprites].filter(([, object]) => object.visible).map(([id]) => id), placements: this.state.map(item => ({ ...item, ...(item.rect ? { rect: { ...item.rect } } : {}) })) }; }

    dispose() { this.disposed = true; this.peers.delete(this); document.fonts?.removeEventListener?.('loadingdone', this.fontListener); this.hidden.clear(); this.clusters.clear(); }
}
