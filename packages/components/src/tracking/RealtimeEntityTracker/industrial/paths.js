import * as THREE from 'three';
import { createPathLine, updatePathGeometry } from '../../../production/ProductionFlow/pathGeometry.js';
import { disposeOwnedVisual } from './models.js';

/** 路线与历史位置都取固定会话配置，线条沿用源流动着色器。 */
export class OperationPaths {
    constructor(tracker) { this.tracker = tracker; this.time = { value: 0 }; this.lines = []; this.zones = []; }

    update() {
        const { owner, config, runtime, snapshot } = this.tracker;
        this.time.value = this.tracker.time;
        const record = owner.entities.get(owner.selectedEntityId);
        const item = record?.raw;
        const key = `${item?.id}:${owner._history?.at ?? Math.floor(this.time.value / 2)}:${snapshot.version}:${JSON.stringify(config.selection)}`;
        if (key !== this.pathKey) {
            this.pathKey = key;
            const points = item && ['vehicle', 'person'].includes(item.type)
                ? [item.route?.points || item.points || [], runtime.profile.historyPoints(item, this.time.value)] : [[], []];
            points.forEach((values, index) => {
                let line = this.lines[index];
                if (!line && values.length > 1) {
                    line = this.lines[index] = createPathLine(index ? '#ffd18b' : '#69dce9', this.time);
                    line.layers.set(config.labelLayer); owner.root.add(line);
                }
                if (line) {
                    line.visible = values.length > 1 && config.selection[index ? 'history' : 'route'];
                    if (values.length > 1) updatePathGeometry(line, values, 0.5 + index * 0.15);
                }
            });
        }
        this.lines.forEach(line => { line.layers.set(config.labelLayer); line.visible = line.visible && record?.group.visible === true; });
        const zones = runtime.profile.config.rules.operations.restrictedZones;
        const zoneKey = JSON.stringify([zones, config.labelLayer]);
        if (zoneKey !== this.zoneKey) {
            this.zones.forEach(disposeOwnedVisual); this.zoneKey = zoneKey;
            this.zones = zones.map(zone => {
                const points = [[zone.minX, 0.5, zone.minZ], [zone.maxX, 0.5, zone.minZ], [zone.maxX, 0.5, zone.maxZ], [zone.minX, 0.5, zone.maxZ]];
                const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point))), new THREE.LineDashedMaterial({ color: '#ffb454', dashSize: 3, gapSize: 2, toneMapped: false }));
                line.computeLineDistances(); line.layers.set(config.labelLayer); owner.root.add(line); return line;
            });
        }
        this.zones.forEach((line, index) => { line.visible = config.selection.restrictedZones && zones[index].scenario === snapshot.operationsScenario && [...owner.entities.values()].some(entity => entity.type === 'person' && entity.effectiveVisible); });
    }

    reset() { this.pathKey = null; this.zoneKey = null; }
    dispose() { [...this.lines, ...this.zones].forEach(disposeOwnedVisual); this.lines = []; this.zones = []; }
}
