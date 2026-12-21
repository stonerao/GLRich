import { Component } from '@w3d/core';
import { departureBoardDefaults, facilityTransform } from '../../catalog/descriptors/StationFacilities.js';
import { createDepartureBoards } from './departures/index.js';
import { addServiceDesks } from './service-desk.js';
import { createSigns } from './signs.js';
import { addTicketGates } from './ticket/index.js';

class StationFacility extends Component {
    static defaultConfig = facilityTransform;

    onConfigUpdate({ position, rotation, scale }) {
        this.componentScene.position.fromArray(position);
        this.componentScene.rotation.fromArray(rotation);
        this.componentScene.scale.fromArray(scale);
    }

    onDispose() {
        const textures = new Set();
        this.componentScene.traverse(child => {
            if (child.material?.map) textures.add(child.material.map);
        });
        for (const texture of textures) texture.dispose();
    }
}

export class StationTicketGates extends StationFacility {
    onMounted() {
        addTicketGates(this.componentScene, createSigns());
        this.onConfigUpdate(this.config);
    }
}

export class StationDepartureBoards extends StationFacility {
    static defaultConfig = departureBoardDefaults;

    async onMounted() {
        if (this.mountSignal.aborted) return;
        this.boards = createDepartureBoards();
        this.elapsed = 0;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.componentScene.add(this.boards.entry, this.boards.hall);
        this.boards.advance(0, this.reducedMotion.matches);
        this.onConfigUpdate(this.config);
    }

    onUpdate(delta) {
        if (this.boards && this.config.rotateTimetable) {
            this.elapsed += delta;
            this.boards.advance(this.elapsed, this.reducedMotion.matches);
        }
    }
}

export class StationServiceDesks extends StationFacility {
    onMounted() {
        addServiceDesks(this.componentScene, createSigns());
        this.onConfigUpdate(this.config);
    }
}
