import { Component } from '@w3d/core';
import { defaultConfig } from '../../catalog/descriptors/RailTrainPlayback.js';
import { createRailFleet } from './fleet.js';
import { createRailSchedule } from './routes.js';

export class RailTrainPlayback extends Component {
    static defaultConfig = defaultConfig;

    onCreate() {
        this.seconds = 0;
        this.playing = this.config.autoStart;
        this.loadVersion = 0;
    }

    onMounted() { return this.loadFleet(); }

    async loadFleet() {
        const version = ++this.loadVersion;
        this.clearFleet();
        this.loadError = null;
        const { modelUrl, routeUrl } = this.config;
        if (!modelUrl || !routeUrl) return;
        this.isLoading = true;
        const loader = this.scene.loaderManager;
        const resolver = loader.getAssetUrlResolver();
        const signal = this.mountSignal;
        try {
            const response = resolver ? await resolver.fetch(routeUrl, { signal }) : await fetch(routeUrl, { signal });
            if (!response.ok) throw new Error(`股道路线加载失败 (${response.status})`);
            const schedule = createRailSchedule(await response.json());
            if (version !== this.loadVersion) return;
            const { scene: template } = await loader.getModelLoader().load(modelUrl, undefined, 'glb');
            if (version !== this.loadVersion) { disposeTrainTemplate(template); return; }
            this.template = template;
            if (!template.getObjectByName('TrainBody') || !template.getObjectByName('TrainWindows')) {
                throw new Error('列车模型缺少车体或车窗');
            }
            this.fleet = createRailFleet(template, schedule.count);
            this.schedule = schedule;
            this.fleet.place(schedule.at(this.seconds));
            this.componentScene.add(this.fleet.root);
        } catch (error) {
            if (version !== this.loadVersion) return;
            this.clearFleet();
            this.loadError = error;
        } finally {
            if (version === this.loadVersion) {
                this.isLoading = false;
                this.scene.getRuntimeService('readiness')?.invalidate();
                this.scene.getRuntimeService('render')?.invalidate('rail-trains');
            }
        }
    }

    updateConfig(config) {
        const changed = ['modelUrl', 'routeUrl'].some(key => config[key] !== undefined && config[key] !== this.config[key]);
        if (config.autoStart !== undefined && config.autoStart !== this.config.autoStart) this.playing = config.autoStart;
        super.updateConfig(config);
        if (changed) return this.loadFleet();
    }

    onUpdate(delta) {
        if (!this.playing || !this.fleet) return;
        this.seconds += delta;
        this.fleet.place(this.schedule.at(this.seconds));
    }

    play() {
        this.playing = true;
        this.scene.getRuntimeService('render')?.invalidate('rail-play');
    }
    pause() {
        this.playing = false;
        this.scene.getRuntimeService('render')?.invalidate('rail-pause');
    }
    stop() {
        this.pause();
        this.seconds = 0;
        if (this.fleet) this.fleet.place(this.schedule.at(0));
    }

    clearFleet() {
        if (this.fleet) {
            this.fleet.root.removeFromParent();
            this.fleet.root.traverse(mesh => {
                if (mesh.isInstancedMesh) {
                    mesh.dispose();
                    mesh.geometry.dispose();
                }
            });
            this.fleet = null;
        }
        if (this.template) {
            disposeTrainTemplate(this.template);
            this.template = null;
        }
        this.isLoading = false;
    }

    onDispose() {
        this.loadVersion++;
        this.clearFleet();
    }
}

function disposeTrainTemplate(template) {
    template.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    });
}
