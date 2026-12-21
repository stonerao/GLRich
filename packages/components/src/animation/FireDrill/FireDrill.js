import { Component } from '@w3d/core';
import { ACESFilmicToneMapping, Group, HemisphereLight, Mesh, MeshBasicMaterial, PMREMGenerator, SphereGeometry } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { defaultConfig } from '../../catalog/descriptors/FireDrill.js';
import { createCordon } from './cordon.js';
import { createEffects } from './effects.js';
import { seating } from './geometry/seating/index.js';
import { createCeiling } from './geometry/ceiling.js';
import { addWayfindingPylons } from './geometry/wayfinding-pylon.js';
import { createPeople } from './people.js';
import { deviceDefinitions } from './devices.js';
import { createDayFixtures } from './appearance/display.js';
import { mountStationAppearance } from './appearance/station.js';
import { cameraViews, collectedAt, cordonCamera, eventCategories, fireDrillView, getScenario, guardStaff, pickupCamera, reviewCamera, reviewStaff, staff } from './scenario.js';

export class FireDrill extends Component {
    static defaultConfig = defaultConfig;

    onCreate() {
        this.seconds = 0;
        this.phase = '';
        this.report = null;
        this.scenario = null;
        this.eventIndex = 0;
        this.visuals = new Group();
        this.visuals.name = '演练动态效果';
        this.visuals.visible = false;
        this.deviceStates = new Map();
        this.deviceLights = new Map();
        this.paused = false;
        this.loadError = '';
    }

    async onMounted() {
        const actor = this.scene.get(this.config.actorModelName);
        const url = actor?.config.url;
        if (!url) {
            this.loadError = '场景缺少演练人物模型，请先绑定人物资源。';
            return;
        }
        this.isLoading = true;
        try {
            const asset = await this.scene.loaderManager.getModelLoader().load(url, undefined, 'glb');
            if (this.mountSignal?.aborted) return;
            const furniture = new Group();
            furniture.name = '候车座椅与导视柱';
            seating(furniture);
            const cabinet = addWayfindingPylons(furniture);
            this.ceiling = createCeiling({ filteredSlats: true });
            furniture.add(this.ceiling, new HemisphereLight('#e7f0ff', '#948f86', 0.83), createDayFixtures());
            this.prepareLighting();
            this.people = createPeople(this.visuals, cabinet, asset);
            this.effects = createEffects(this.visuals);
            this.cordon = createCordon(this.visuals);
            this.addDeviceLights();
            this.componentScene.add(furniture, this.visuals);
            this.stationAppearance = await mountStationAppearance(this, this.ceiling).catch(error => {
                if (!this.mountSignal?.aborted) {
                    this.appearanceError = '站内光照与反射加载失败';
                    console.warn(this.appearanceError, error);
                }
                return null;
            });
        } catch (error) {
            if (!this.mountSignal?.aborted) this.loadError = error instanceof Error ? error.message : '演练资源加载失败';
        } finally {
            this.isLoading = false;
        }
    }

    prepareLighting() {
        const renderer = this.scene.renderer.instance;
        const scene = this.scene.scene;
        this.renderDefaults = { mapping: renderer.toneMapping, exposure: renderer.toneMappingExposure,
            environment: scene.environment, intensity: scene.environmentIntensity };
        const room = new RoomEnvironment();
        const generator = new PMREMGenerator(renderer);
        try {
            this.environment = generator.fromScene(room, 0.04);
            scene.environment = this.environment.texture;
            scene.environmentIntensity = 0.49;
            renderer.toneMapping = ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.12;
        } finally {
            generator.dispose();
            room.dispose();
        }
    }

    onDispose() {
        this.stationAppearance?.dispose();
        if (!this.renderDefaults) return;
        const renderer = this.scene.renderer.instance, scene = this.scene.scene;
        if (scene.environment === this.environment?.texture) {
            scene.environment = this.renderDefaults.environment;
            scene.environmentIntensity = this.renderDefaults.intensity;
        }
        renderer.toneMapping = this.renderDefaults.mapping;
        renderer.toneMappingExposure = this.renderDefaults.exposure;
        this.environment?.dispose();
        const textures = new Set();
        this.componentScene.traverse(node => {
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of materials) if (material?.map?.isCanvasTexture) textures.add(material.map);
        });
        for (const texture of textures) texture.dispose();
    }

    addDeviceLights() {
        const geometry = new SphereGeometry(0.075, 8, 6);
        const material = new MeshBasicMaterial({ color: '#76edb4', toneMapped: false });
        for (const [key, device] of Object.entries(deviceDefinitions)) {
            if (device.category !== 'lighting') continue;
            const group = new Group();
            for (const position of device.positions) {
                const marker = new Mesh(geometry, material);
                marker.position.set(position[0], key === 'exit' ? position[1] : 9.75, position[2]);
                group.add(marker);
            }
            group.visible = false;
            this.visuals.add(group);
            this.deviceLights.set(key, group);
        }
    }

    getSnapshot() {
        return {
            ready: Boolean(this.people), error: this.loadError, paused: this.paused,
            elapsed: this.seconds, stage: this.phase, report: this.report,
            appearance: this.stationAppearance?.status(), appearanceError: this.appearanceError,
            devices: Object.entries(deviceDefinitions).map(([key, device]) => ({
                ...device, state: this.deviceStates.get(key) || '待联动',
            })),
            ...this.readings(),
        };
    }

    readings() {
        const plan = this.scenario, time = this.seconds;
        if (!plan) return { smoke: '', video: '', roster: [] };
        const smoke = time < 1 ? '烟感待命' : time < plan.fireOut ? '烟感已报警'
            : time < plan.checked ? '烟雾浓度回落' : '烟感恢复正常';
        const video = time < 2 ? '视频待命' : time < 11 ? '视频发现黑烟'
            : time < plan.fireOut ? '视频确认明火' : time < plan.checked ? '视频持续复核' : '视频未见复燃';
        const patrol = time < 4 ? '已通知' : time < collectedAt ? '导视柱取灭火器' : time < 19 ? '前往现场'
            : time < plan.sprayStart ? '已到场' : time < plan.fireOut ? '灭火／警戒' : '协助复核';
        const guide = time < 4 ? '已通知' : time < 6 ? '前往疏散点'
            : this.report.evacuated < this.report.total ? '引导旅客' : '清点完毕';
        const guard = time < 4 ? '已通知' : time < 13.7 ? '携带器材前往' : time < 23.6 ? '布设警戒线' : '在岗警戒';
        const review = time < plan.reviewDispatch ? '待命' : time < plan.reviewArrival ? '前往警戒口门' : '现场复核';
        const rows = [patrol, patrol, guide, guide, guard, guard, review, review];
        const roster = time < 3 ? [] : [...staff, ...guardStaff, ...reviewStaff].map(({ id, role }, index) => ({
            id, role, state: time >= plan.finish ? '已撤离' : time < plan.checked ? rows[index]
                : (index === 4 || index === 5) && time < plan.checked + 9.8 ? '收回警戒线' : '正在撤离',
        }));
        return { smoke, video, roster };
    }

    getViews() {
        const views = [...cameraViews];
        const plan = this.scenario;
        const time = this.seconds;
        if (plan) {
            if (time >= 5.8 && time < 10.65) views[3] = pickupCamera;
            else if (time >= plan.fireOut + 3 && time < plan.checked) views[3] = reviewCamera;
            else if ((time >= 13.6 && time < 23.65) || (time >= plan.checked && time < plan.checked + 9.8)) views[3] = cordonCamera;
        }
        return { home: fireDrillView, monitors: views };
    }

    start(mode = 'standard') {
        if (!this.people || this.report?.outcome === '演练进行中') return;
        const scenario = getScenario(mode === 'blocked' ? 'blocked' : 'standard');
        this.scenario = scenario;
        this.seconds = 0;
        this.eventIndex = 0;
        this.deviceStates.clear();
        for (const light of this.deviceLights.values()) light.visible = false;
        this.paused = false;
        const started = new Date();
        const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium' })
            .format(started).replace(/[^0-9]/g, '');
        this.report = { id: 'YWF2-' + local + '-' + globalThis.crypto.randomUUID().slice(0, 8), mode: scenario.blocked ? 'blocked' : 'standard',
            started: started.toISOString(), stopped: '', outcome: '演练进行中', total: this.people.passengerCount, evacuated: 0, entries: [] };
        this.people.setup(scenario);
        this.visuals.visible = true;
        this.advance(0);
    }

    pause() {
        if (this.report?.outcome !== '演练进行中' || this.paused) return;
        this.paused = true;
        this.append(this.seconds, '演练控制', '操作员', '演练已暂停。');
    }

    resume() {
        if (!this.paused) return;
        this.paused = false;
        this.append(this.seconds, '演练控制', '操作员', '继续演练。');
    }

    stop() {
        if (this.report?.outcome !== '演练进行中') return;
        this.append(this.seconds, '演练控制', '操作员', '提前退出演练。');
        this.finish('演练中止');
    }

    finish(outcome) {
        this.report.outcome = outcome;
        this.report.stopped = new Date().toISOString();
        this.phase = outcome;
        this.paused = false;
        this.visuals.visible = false;
        this.people.resetCabinet();
    }

    append(elapsed, phase, actor, action, metadata = {}) {
        this.report.entries.push({ elapsed, occurredAt: new Date().toISOString(), phase, actor, action,
            evacuated: this.report.evacuated, ...metadata });
    }

    onUpdate(delta) {
        this.stationAppearance?.update();
        const { x, y, z } = this.scene.camera.instance.position;
        if (this.ceiling) this.ceiling.visible = y < 24 && y > -0.3 && x > -63 && x < 71 && z > -250 && z < 216;
        if (this.report?.outcome === '演练进行中' && !this.paused) this.advance(Math.min(delta, 0.5));
    }

    advance(delta) {
        const plan = this.scenario;
        const elapsed = this.seconds = Math.min(plan.finish, this.seconds + delta);
        const { evacuated, nozzle, arrivals } = this.people.update(elapsed, delta, plan);
        this.effects(elapsed, plan, nozzle);
        this.cordon(elapsed, plan.checked);
        while (this.eventIndex < plan.events.length && plan.events[this.eventIndex][0] <= elapsed) {
            const [seconds, category, actor, action, stage, deviceAction] = plan.events[this.eventIndex++];
            const device = deviceAction && deviceDefinitions[deviceAction.device];
            if (stage) this.phase = stage;
            if (device) {
                this.deviceStates.set(deviceAction.device, deviceAction.result);
                const model = this.deviceLights.get(deviceAction.device);
                if (model) model.visible = deviceAction.result === '已点亮（模拟）';
            }
            this.append(seconds, eventCategories[category], actor, action, device ? {
                device: device.name, point: device.id, source: device.source, result: deviceAction.result,
            } : {});
        }
        for (let index = this.report.evacuated; index < evacuated; index++) {
            const arrival = arrivals[index];
            this.report.evacuated = index + 1;
            this.append(arrival.time, '疏散清点', arrival.name, '跑出疏散路线并计入集合点。', { passage: arrival.passage, result: '已到安全区' });
        }
        if (elapsed >= plan.finish) this.finish('演练完成');
    }
}
