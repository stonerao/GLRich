import * as THREE from 'three';
import { createPathLine, updatePathGeometry, updatePathEndpoint } from '../../production/ProductionFlow/pathGeometry.js';

export class PatrolTracks {
    constructor(patrol) {
        this.patrol = patrol;
        this.lines = new Map();
        this.group = new THREE.Group();
        this.time = { value: 0 };
        patrol.owner.componentScene.add(this.group);
    }

    update(force = false) {
        const patrol = this.patrol, seconds = patrol.snapshot?.operations?.seconds;
        if (!Number.isFinite(seconds)) return;
        this.time.value = seconds;
        const revision = `${patrol.snapshot.generation}:${patrol.snapshot.version}`;
        const rebuild = force || revision !== this.revision || Math.abs(seconds - this.seconds) >= 1 || this.seconds === undefined;
        this.revision = revision;
        const active = new Set();
        for (const [id, { fact, root }] of patrol.entries) {
            if (!root.visible) continue;
            if (!patrol.tracks.all && id !== patrol.selectedId) continue;
            for (const kind of ['history', 'future']) {
                if (!patrol.tracks[kind]) continue;
                const key = `${id}:${kind}`;
                let line = this.lines.get(key);
                if (rebuild || !line) {
                    const points = kind === 'history' ? patrol.getHistory(id, patrol.tracks.range) : fact.future;
                    if (!points || points.length < 2) continue;
                    if (!line) {
                        line = createPathLine(kind === 'history' ? '#ffd18b' : '#69dce9', this.time);
                        line.layers.set(patrol.options.businessLayer);
                        this.group.add(line); this.lines.set(key, line);
                    }
                    updatePathGeometry(line, points, fact.type === 'robot' ? 0.12 : 0);
                } else updatePathEndpoint(line, fact.position, kind === 'future', fact.type === 'robot' ? 0.12 : 0);
                active.add(key);
            }
        }
        for (const [key, line] of this.lines) if (!active.has(key)) {
            line.geometry.dispose(); line.material.dispose(); line.removeFromParent(); this.lines.delete(key);
        }
        if (rebuild) this.seconds = seconds;
    }

    dispose() {
        for (const line of this.lines.values()) { line.geometry.dispose(); line.material.dispose(); }
        this.lines.clear(); this.group.removeFromParent();
    }
}
