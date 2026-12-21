import { createIndustrialSession, applySessionCommand, IndustrialSessionSynchronizer } from '@w3d/industrial';
import { compileIndustrialProfile } from '@w3d/industrial/alumina';
import { IndustrialWorkspaceData } from './workspaceData.js';
import { installProcessSpace } from './process-space/index.js';

export class IndustrialRuntime {
    constructor(scene, config, options = {}) {
        this.scene = scene;
        this.profile = compileIndustrialProfile(config);
        this.config = this.profile.config;
        this.options = { ...options };
        this.mode = options.mode || 'sandbox';
        this.listeners = new Set();
        this.frameListeners = new Set();
        this.disposed = false;
        this.abort = new AbortController();
        this.connectionVersion = 0;
        this.pending = Promise.resolve();
        this.lastPublishedAt = -Infinity;
        this.snapshot = null;
        this.workspaceData = new IndustrialWorkspaceData(this);
        if (this.mode === 'sandbox') this.startSandbox();
    }

    /** @param {{mode: 'sandbox'|'remote', command?: Function, synchronizer?: IndustrialSessionSynchronizer}} connection */
    connect({ mode, command, synchronizer }) {
        if (this.disposed) throw new Error('工业运行实例已销毁');
        if (!['sandbox', 'remote'].includes(mode)) throw new Error('工业会话连接模式无效');
        this.abort.abort();
        this.abort = new AbortController();
        this.connectionVersion++;
        this.pending = Promise.resolve();
        this.mode = mode;
        this.options.command = command;
        this.synchronizer = synchronizer || null;
        this.snapshot = null;
        this.workspaceData.reset();
        this.lastPublishedAt = -Infinity;
        if (!this.synchronizer && mode === 'sandbox') this.startSandbox();
        else this.update(this.scene.getFrameTime(), true);
        return this.getStatus();
    }

    startSandbox() {
        const now = this.options.wallNow?.() ?? Date.now();
        const monotonic = this.scene.getFrameTime();
        const config = this.config;
        const sessionId = this.options.sessionId || globalThis.crypto.randomUUID();
        const businessDate = new Intl.DateTimeFormat('sv-SE', { timeZone: config.businessTimeZone }).format(new Date(now));
        const state = createIndustrialSession({
            sessionId,
            businessProjectId: this.options.businessProjectId || 'sandbox',
            configVersion: config.configVersion,
            businessDate,
            operationsScenario: config.defaults.operationsScenario,
            businessScenario: config.defaults.businessScenario,
            operationsDuration: config.timeDomains.operations.durationSeconds,
            productionDuration: config.timeDomains.production.durationSeconds,
            playing: this.options.playing !== false
        }, now);
        this.synchronizer = new IndustrialSessionSynchronizer(sessionId);
        this.synchronizer.observe({ state, version: 0, serverNowMs: now }, { sentAtMs: monotonic, receivedAtMs: monotonic });
        this.update(monotonic);
    }

    restoreSession(observation, timing) {
        if (this.disposed) return false;
        if (!this.synchronizer || this.synchronizer.sessionId !== observation.state.sessionId) {
            this.workspaceData.reset();
            this.synchronizer = new IndustrialSessionSynchronizer(observation.state.sessionId);
        }
        const accepted = this.synchronizer.observe(observation, timing);
        if (accepted) this.update(timing.receivedAtMs, true);
        return accepted;
    }

    command(command) {
        const connectionVersion = this.connectionVersion;
        const run = async () => {
            if (this.disposed || connectionVersion !== this.connectionVersion) throw new Error('工业会话连接已失效');
            const current = this.synchronizer?.sample(this.scene.getFrameTime());
            if (!current) throw new Error('业务会话尚未就绪');
            let receipt;
            if (this.mode === 'sandbox') {
                receipt = {
                    state: applySessionCommand(current.state, command, current.serverNowMs, this.profile),
                    version: current.version + 1
                };
            } else {
                if (!this.options.command) throw new Error('当前宿主没有授权业务命令通道');
                receipt = await this.options.command({
                    sessionId: current.state.sessionId,
                    clientRequestId: globalThis.crypto.randomUUID(),
                    expectedVersion: current.version,
                    command
                }, this.abort.signal);
                if (this.disposed || connectionVersion !== this.connectionVersion) throw new Error('工业会话连接已失效');
            }
            this.synchronizer.applyReceipt(receipt);
            this.update(this.scene.getFrameTime(), true);
            return this.getStatus();
        };
        const result = this.pending.then(run);
        this.pending = result.catch(() => {});
        return result;
    }

    update(monotonicNowMs, force = false) {
        if (this.disposed) return;
        const current = this.synchronizer?.sample(monotonicNowMs);
        if (!current) return;
        this.snapshot = {
            ...this.profile.sampleSession(current.state, current.serverNowMs),
            sessionId: current.state.sessionId,
            version: current.version,
            mode: current.state.mode,
            sessionMode: this.mode,
            uncertaintyMs: current.uncertaintyMs
        };
        this.frameListeners.forEach(listener => listener(this.snapshot));
        if (force || monotonicNowMs - this.lastPublishedAt >= 100) {
            this.lastPublishedAt = monotonicNowMs;
            const status = this.getStatus();
            this.listeners.forEach(listener => listener(status));
        }
    }

    getStatus() {
        return this.snapshot ? JSON.parse(JSON.stringify(this.snapshot)) : null;
    }

    getSessionSnapshot() {
        return this.synchronizer?.sample(this.scene.getFrameTime()) || null;
    }

    /** @param {Parameters<IndustrialWorkspaceData['setFacts']>[0]} facts */
    setBusinessFacts(facts) { return this.workspaceData.setFacts(facts); }

    /** @param {Parameters<IndustrialWorkspaceData['getWorkspace']>[0]} query */
    getBusinessWorkspace(query) { return this.workspaceData.getWorkspace(query); }

    /** @param {string} ref @param {Parameters<IndustrialWorkspaceData['getDetails']>[1]} query */
    getObjectDetails(ref, query) { return this.workspaceData.getDetails(ref, query); }

    getControlState() {
        if (this.disposed) return null;
        const current = this.getSessionSnapshot();
        if (!current) return null;
        const { state, serverNowMs } = current;
        const availability = (command) => {
            try {
                applySessionCommand(state, command, serverNowMs, this.profile);
                return { command, enabled: true, reason: '' };
            } catch (error) {
                return { command, enabled: false, reason: error.message };
            }
        };
        const actions = {};
        for (const type of ['operations.play', 'operations.pause', 'operations.restart', 'production.enter', 'production.exit', 'production.play', 'production.pause']) actions[type] = availability({ type });
        for (const domain of ['operations', 'production']) actions[`${domain}.seek`] = availability({ type: `${domain}.seek`, seconds: state[domain].anchorSeconds });
        const rates = (this.profile.operationsRates || []).map(rate => ({ value: rate, ...availability({ type: 'operations.rate', rate }) }));
        const scenarios = ['normal', 'incident'].map(scenario => ({ value: scenario, ...availability({ type: 'operations.scenario', scenario }) }));
        const snapshot = this.profile.sampleSession(state, serverNowMs);
        const recoveries = snapshot.objects.map(entity => ({
            id: entity.id,
            ...availability({ type: 'operations.recover', id: entity.id })
        }));
        const inspectors = this.profile.inspectors.map(inspector => {
            const entity = snapshot.objects.find(item => item.id === inspector.id);
            const commands = {};
            for (const action of ['start', 'pause', 'resume', 'return', 'online', 'offline']) commands[action] = availability({ type: 'inspection.command', id: inspector.id, action });
            const routes = this.profile.inspectionRoutes.filter(route => route.type === inspector.type).map(route => ({
                id: route.id, name: route.name || route.id,
                ...availability({ type: 'inspection.command', id: inspector.id, action: 'route', routeId: route.id })
            }));
            return { id: inspector.id, entity, actions: commands, routes };
        });
        return JSON.parse(JSON.stringify({ ...snapshot, sessionId: state.sessionId, configVersion: state.configVersion, version: current.version, actions, rates, scenarios, inspectors, recoveries }));
    }

    subscribe(listener, { frames = false } = {}) {
        const listeners = frames ? this.frameListeners : this.listeners;
        listeners.add(listener);
        if (this.snapshot) listener(this.getStatus());
        return () => listeners.delete(listener);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.connectionVersion++;
        this.abort.abort();
        this.listeners.clear();
        this.frameListeners.clear();
        this.snapshot = null;
        this.workspaceData.reset();
    }
}

export function installIndustrialRuntime(scene, config, options) {
    if (!config?.enabled) {
        scene.removeRuntimeService('processSpace');
        scene.removeRuntimeService('industrial');
        return null;
    }
    scene.removeRuntimeService('processSpace');
    const runtime = scene.setRuntimeService('industrial', new IndustrialRuntime(scene, config, options));
    const source = config.dataSources.find(item => item.params?.sceneModelRef);
    if (source) installProcessSpace(scene, { factoryRef: source.params.sceneModelRef, visible: false });
    return runtime;
}
