import { Group } from 'three';
import { createDepartureBoards } from './departures/index.js';
import { collectPlacements, instanceFacilityParts } from './instancing.js';
import { addServiceDesks } from './service-desk.js';
import { createSigns } from './signs.js';
import { addTicketGates } from './ticket/index.js';

export class StationFacilitiesPreset {
    root = new Group();
    gates = new Group();
    desks = new Group();
    elapsed = 0;

    async mount(signal, deskPlacements) {
        if (signal.aborted) return;
        this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
        const signs = createSigns();
        this.gates.name = '检票口';
        this.desks.name = '问询台';
        addTicketGates(this.gates, signs, collectPlacements);
        addServiceDesks(this.desks, signs, deskPlacements);
        this.boards = createDepartureBoards();
        this.root.add(this.gates, this.desks, this.boards.entry, this.boards.hall);
        for (const group of this.root.children) instanceFacilityParts(group);
        this.boards.advance(0, this.motionPreference.matches);
    }

    configure({ ticketGates, serviceDesks, departureBoards, rotateTimetable }) {
        if (!this.boards) return;
        this.gates.visible = ticketGates;
        this.desks.visible = serviceDesks;
        this.boards.entry.visible = this.boards.hall.visible = departureBoards;
        this.playing = departureBoards && rotateTimetable;
    }

    update(delta) {
        if (!this.playing) return false;
        this.elapsed += delta;
        return this.boards.advance(this.elapsed, this.motionPreference.matches);
    }

    dispose() {
        const resources = new Set();
        this.root.traverse(object => {
            if (object.isInstancedMesh) object.dispose();
            if (object.geometry) resources.add(object.geometry);
            if (!object.material) return;
            for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
                resources.add(material);
                if (material.map) resources.add(material.map);
            }
        });
        for (const resource of resources) resource.dispose();
        this.root.removeFromParent();
        this.root.clear();
    }
}
