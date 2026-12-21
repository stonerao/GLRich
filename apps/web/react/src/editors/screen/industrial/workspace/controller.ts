import type { IndustrialActionOptions, IndustrialWorkspace } from './registry';
import type { BusinessObject, WorkspaceDependencies, WorkspaceOption, WorkspaceState } from './model';
import { visibleOperations, workspaceLayers } from './model';
import { WorkspaceBindings } from './bindings';
import { dashboardGroup, resolveDashboardMetric } from './dashboard';
import type { IndustrialControlSnapshot, VisualSource } from '../controls/model';
import { readEditorStorage } from '../../../../shared/editor-storage';
let visibilitySequence = 0;
export class WorkspaceController {
    readonly bindings: WorkspaceBindings;
    private abort = new AbortController();
    private disposed = false;
    private refreshing: Promise<void> | null = null;
    private factsKey = '';
    private generation = 0;
    private timer: ReturnType<typeof setInterval> | null = null;
    private tourRunning = false;
    private productionRef = '';
    private productionOwner = '';
    private productionQueue: Promise<void> = Promise.resolve();
    private monitorOwners = new Map<string, string>();
    private monitorRoutes = new Map<string, { componentId: string; sceneRef: string; signal: AbortSignal; release(): void }>();
    private visibilityOwner = `workspace-filter:${++visibilitySequence}`;
    private visibilityTargets = new Map<string, {
        sceneId: string;
        kind: 'tracker' | 'patrol';
        featureRef: string;
        owner: string;
    }>();
    private dashboardVersion = 0;
    private dashboardOwner = '';
    constructor(readonly state: WorkspaceState, readonly deps: WorkspaceDependencies) { this.bindings = new WorkspaceBindings(deps); }
    ready() { return !this.disposed && this.deps.current?.() !== false && !this.state.pending && this.state.context?.phase === 'ready' && !!this.state.data?.ready; }
    query() {
        const s = this.state;
        return { processId: s.process || undefined, feature: s.feature || undefined, keyword: s.keyword, area: s.area, onlyIssues: s.onlyIssues, metricRef: s.metricRef || undefined, selectedRef: s.workspace === 'operations' ? undefined : s.selectedId || undefined, hiddenIds: s.hiddenIds, favorites: s.favorites, days: s.days,
            dashboardMetricRef: s.workspace === 'dashboard' ? s.dashboardMetricRef || undefined : undefined, dashboardDays: s.dashboardDays };
    }
    async request(operation: string, payload: Record<string, any>, signal = this.abort.signal) {
        signal.throwIfAborted();
        const sceneId = this.deps.sceneId(), generation = this.generation, lifecycle = this.abort.signal;
        lifecycle.throwIfAborted();
        if (this.deps.current?.() === false) throw new Error('工作台场景尚未就绪或页面不可见');
        if (!sceneId || this.deps.option().dataMode !== 'bound')
            throw new Error('请绑定唯一的工业场景');
        const result = await this.deps.request({ componentId: sceneId, operation, [operation]: payload, signal });
        signal.throwIfAborted();
        lifecycle.throwIfAborted();
        if (generation !== this.generation || sceneId !== this.deps.sceneId() || this.deps.current?.() === false)
            throw new Error('场景已切换，请重新操作');
        if (!result?.success)
            throw new Error(result?.message || '场景没有完成操作');
        return result.value;
    }
    process(action: string, values: Record<string, any> = {}, signal?: AbortSignal) { return this.request('industrial', { action: 'process', process: { action, ...values } }, signal); }
    refresh() {
        if (this.disposed)
            return Promise.resolve();
        if (this.refreshing)
            return this.refreshing;
        const attempt = this.read().finally(() => { if (this.refreshing === attempt) this.refreshing = null; });
        this.refreshing = attempt;
        return attempt;
    }
    private async read() {
        const s = this.state, generation = this.generation, lifecycle = this.abort.signal;
        try {
            const controls = await this.request('industrial', { action: 'controls' });
            s.controls = controls;
            s.context = controls.context;
            if (s.context?.phase !== 'ready')
                throw new Error(s.context?.message || '等待工业会话');
            const key = JSON.stringify([this.deps.sceneId(), s.context.sessionId, s.context.version]);
            if (s.context.mode === 'remote' && this.factsKey !== key) {
                s.pending = true;
                s.details = null;
                this.bindings.apply(s);
                this.deps.changed();
                const facts = await this.deps.loadFacts(s.context, this.abort.signal);
                lifecycle.throwIfAborted();
                const current = await this.request('industrial', { action: 'controls' });
                s.controls = current;
                s.context = current.context;
                if (facts.sessionId !== current.context?.sessionId || facts.version !== current.context?.version)
                    throw new Error('事实版本变化，等待三个业务接口同步');
                const accepted = await this.request('industrial', { action: 'facts', facts });
                if (accepted === false)
                    throw new Error('业务会话已经变化，等待新版本事实');
                this.factsKey = key;
            }
            this.readFavorites();
            if (s.workspace === 'operations')
                await this.syncOperationsVisibility();
            lifecycle.throwIfAborted();
            const validate = (data: any) => {
                // 同版本重连也会清空 SDK 事实，读取回执失效后须重新加载三类事实。
                if (s.context?.mode === 'remote' && data.factsReady === false)
                    this.factsKey = '';
                if (!data.ready || data.sessionId !== s.context?.sessionId || data.version !== s.context?.version || s.context?.mode === 'remote' && !data.factsReady)
                    throw new Error('等待当前会话的业务事实');
                if (s.workspace === 'dashboard' && !data.dashboard?.ready)
                    throw new Error('等待六组看板来源目录，当前配置未提供看板数据');
            };
            const query = this.query(), keyBefore = JSON.stringify(query);
            let clearedSelection: 'missing' | 'ambiguous' | null = null;
            if (s.pending && s.workspace === 'business' && s.selectedId) {
                const directory = await this.request('industrial', { action: 'workspace', query: { ...query, selectedRef: undefined } });
                if (keyBefore !== JSON.stringify(this.query())) return;
                validate(directory);
                const matches = directory.allEntities.filter((item: BusinessObject) => item.id === s.selectedId || item.sourceEntityId === s.selectedId);
                const summary = directory.summary?.some((item: { ref?: string; entityRef?: string }) => item.ref === s.metricRef && item.entityRef === s.selectedId);
                if (!summary && matches.length !== 1) clearedSelection = matches.length ? 'ambiguous' : 'missing';
            }
            const data = await this.request('industrial', { action: 'workspace', query: clearedSelection ? { ...query, selectedRef: undefined, metricRef: undefined } : query });
            if (keyBefore !== JSON.stringify(this.query()))
                return;
            validate(data);
            if (clearedSelection) {
                if (s.dialog === 'metric' || s.dialog === 'details') {
                    const role = s.dialog === 'metric' ? 'trend' : 'details';
                    if (this.bindings.entries(s, role).length) this.bindings.panel(s, role, false);
                    else { s.dialog = ''; s.activePanels[role] = false; }
                }
                s.selectedId = ''; s.metricRef = ''; s.details = null;
                s.notice = clearedSelection === 'ambiguous' ? '原选择对象引用不唯一，已取消选择，请重新选择。' : '原选择对象已不存在，已取消选择，请重新选择。';
            }
            s.data = data;
            s.date = data.date || '';
            s.process = data.process.ref;
            s.feature = data.feature;
            s.pending = false;
            s.error = '';
            this.readFavorites();
            if (s.selectedId)
                await this.readDetails();
            this.bindings.apply(s);
            if (clearedSelection) {
                try { await this.syncRoute(true); }
                catch { s.notice += ' 页面地址同步失败，请检查地址栏。'; }
            }
        }
        catch (error) {
            if (!this.disposed && generation === this.generation && !lifecycle.aborted && this.deps.current?.() !== false) {
                s.pending = true;
                s.error = (error as Error).message;
                try {
                    this.bindings.apply(s);
                }
                catch (bindingError) {
                    s.error = (bindingError as Error).message;
                }
            }
        }
        this.deps.changed();
    }
    getObjects(): BusinessObject[] {
        return this.state.workspace === 'operations' ? this.state.controls?.controls?.objects || [] : this.state.data?.allEntities || [];
    }
    getReferences() {
        const option = this.deps.option();
        const currentRef = (kind: 'tracker' | 'patrol') => {
            const configured = option[kind === 'tracker' ? 'trackerRef' : 'patrolRef'];
            const sources = (this.state.controls?.[kind === 'tracker' ? 'trackers' : 'patrols'] || []).filter(item => !configured || item.ref === configured);
            return sources.length === 1 ? sources[0].ref : configured || '';
        };
        const monitors = this.bindings.entries(this.state, 'monitor');
        const monitor = monitors.length === 1 ? this.deps.nativeControls.get(monitors[0].componentId, this.deps.sceneId())?.getState() : null;
        return { productionRef: this.productionRef || option.productionRef || '', trackerRef: currentRef('tracker'), patrolRef: currentRef('patrol'), cameraRef: monitor?.selectedRef || '' };
    }
    private operationSources() {
        return (['tracker', 'patrol'] as const).map(kind => {
            const configured = this.deps.option()[kind === 'tracker' ? 'trackerRef' : 'patrolRef'];
            const matches = (this.state.controls?.[kind === 'tracker' ? 'trackers' : 'patrols'] || []).filter(item => !configured || item.ref === configured);
            if (matches.length !== 1)
                throw new Error(`请选择唯一的 ${kind} 运行组件`);
            if (!matches[0].status.ready || !matches[0].status.visibility)
                throw new Error(`等待 ${kind} 实体显示服务`);
            return { kind, source: matches[0] };
        });
    }
    private async syncOperationsVisibility() {
        const ids = new Set(visibleOperations(this.state, true).map(entity => entity.id));
        const sources = this.operationSources();
        this.state.visibilityRefs = sources.map(({ source }) => source.ref);
        for (const { kind, source } of sources) {
            const visibility = source.status.visibility!;
            const selected = visibility.entities.filter(entity => ids.has(entity.id)).map(entity => entity.id);
            if (visibility.filterOwner === this.visibilityOwner && visibility.filterIds && selected.length === visibility.filterIds.length && selected.every(id => visibility.filterIds!.includes(id)))
                continue;
            this.visibilityTargets.set(`${kind}:${source.ref}:${this.visibilityOwner}`, { sceneId: this.deps.sceneId(), kind, featureRef: source.ref, owner: this.visibilityOwner });
            this.state.controls = await this.request('industrial', { action: 'visual', visual: { action: 'visibilityFilter', kind, featureRef: source.ref, ids: selected, owner: this.visibilityOwner } });
        }
        if (this.state.selectedId && !this.operationVisible(this.state.selectedId)) {
            this.state.selectedId = '';
            this.state.details = null;
        }
    }
    private operationVisible(id: string) {
        return this.operationSources().some(({ source }) => source.status.visibility!.entities.some(entity => entity.id === id && entity.visible));
    }
    private releaseVisibility() {
        for (const target of this.visibilityTargets.values()) {
            void this.deps.request({ componentId: target.sceneId, operation: 'industrial', industrial: { action: 'visual', visual: { action: 'restoreVisibility', kind: target.kind, featureRef: target.featureRef, owner: target.owner } } }).catch(() => { });
        }
        this.visibilityTargets.clear();
    }
    object(ref: string) {
        const matches = this.getObjects().filter(item => item.id === ref || item.sourceEntityId === ref);
        if (matches.length !== 1)
            throw new Error(matches.length ? '对象引用不唯一' : '对象不属于当前工作台');
        return matches[0];
    }
    async syncRoute(replace = false) {
        if (this.deps.option().syncRoute === false)
            return;
        const s = this.state;
        await this.deps.route({ workspace: s.workspace, process: s.workspace === 'business' ? s.process : undefined, feature: s.workspace === 'business' ? s.feature : undefined, date: s.date || undefined, entityId: s.selectedId || undefined }, replace);
    }
    async activate(workspace: IndustrialWorkspace, process: string | undefined, options: IndustrialActionOptions, route = true) {
        this.dashboardVersion++;
        if (this.refreshing)
            await this.refreshing;
        await this.productionQueue;
        options.signal.throwIfAborted();
        if (this.state.dialog === 'monitor')
            await this.monitor('close', {}, options);
        if (this.state.workspace === 'dashboard' && workspace !== 'dashboard')
            this.closeDashboard();
        if (this.state.workspace === 'production' && workspace !== 'production' && this.productionRef)
            await this.production('exit', { ...options, owner: this.productionOwner || options.owner });
        if (workspace === 'production' && (this.state.workspace !== 'production' || this.productionOwner !== options.owner))
            await this.production('enter', options);
        this.stopTours();
        if (process && this.state.data?.processes && !this.state.data.processes.some(item => item.ref === process))
            throw new Error('工序不属于当前配置');
        const changed = this.state.workspace !== workspace || !!process && process !== this.state.process;
        if (changed || this.state.cadActive)
            this.bindings.closePanels(this.state);
        this.state.cadActive = false;
        if (changed) {
            this.state.selectedId = '';
            this.state.metricRef = '';
            this.state.details = null;
            this.state.feature = '';
            this.state.hiddenIds = [];
            this.state.area = '';
            this.state.keyword = '';
        }
        this.state.workspace = workspace;
        this.state.notice = '';
        if (process)
            this.state.process = process;
        await this.refresh();
        options.signal.throwIfAborted();
        if (!this.ready())
            throw new Error(this.state.error || '工作台尚未就绪');
        if (workspace === 'business') {
            await this.process('view', { view: { processId: this.state.process, feature: this.state.feature, date: this.state.date, selectedId: this.state.selectedId } }, options.signal);
            await this.process('show', {}, options.signal);
        }
        else
            await this.process('hide', {}, options.signal);
        if (this.state.sceneOnly)
            this.bindings.sceneOnly(this.state, true);
        this.deps.setLayer(workspaceLayers[workspace]);
        if (route)
            await this.syncRoute();
        this.deps.changed();
    }
    async enterCad(options: IndustrialActionOptions) {
        const sceneId = this.deps.sceneId(), ref = this.deps.option().cadRef;
        const targets = this.deps.components().filter(component => component.key === 'FloorPlanView' && component.layer === workspaceLayers.cad && component.option.mode === 'point-edit' && component.option.sceneRef === sceneId && (!ref || component.option.featureRef === ref));
        if (targets.length !== 1 || !targets[0].option.featureRef)
            throw new Error('请绑定唯一的 CAD 点位编辑组件及真实点位来源');
        const snapshot = await this.request('control', { type: 'inspect' }, options.signal);
        if (snapshot.cameras.filter((item: any) => item.ref === targets[0].option.featureRef).length !== 1)
            throw new Error('CAD 点位来源不属于当前场景');
        await this.productionQueue;
        if (this.productionRef)
            await this.production('exit', { ...options, owner: this.productionOwner || options.owner });
        this.stopTours();
        if (this.state.dialog === 'monitor')
            await this.monitor('close', {}, options);
        this.bindings.closePanels(this.state);
        if (this.state.sceneOnly)
            this.bindings.sceneOnly(this.state, false);
        await this.process('hide', {}, options.signal);
        options.signal.throwIfAborted();
        this.state.cadActive = true;
        this.deps.setLayer(workspaceLayers.cad);
        this.deps.changed();
        return { componentId: targets[0].id, featureRef: targets[0].option.featureRef, layer: workspaceLayers.cad };
    }
    async exitCad(options: IndustrialActionOptions) {
        if (!this.state.cadActive)
            return { closed: false };
        await this.activate(this.state.workspace, this.state.process, options);
        return { closed: true, workspace: this.state.workspace };
    }
    production(action: 'enter' | 'exit', options: IndustrialActionOptions) {
        const sceneRef = this.deps.sceneId();
        const run = this.productionQueue.then(() => {
            if (sceneRef !== this.deps.sceneId())
                throw new Error('生产讲解目标场景已更换');
            return this.applyProduction(action, options);
        });
        this.productionQueue = run.then(() => undefined, () => undefined);
        return run;
    }
    private async applyProduction(action: 'enter' | 'exit', options: IndustrialActionOptions) {
        if (action === 'enter') {
            const data = await this.request('production', { action: 'inspect' }, options.signal);
            const configured = this.deps.option().productionRef;
            const matches = data.sources.filter((item: any) => !configured || item.featureRef === configured);
            if (matches.length !== 1 || !matches[0].status.ready)
                throw new Error('请绑定唯一且已就绪的生产讲解实例');
            this.productionRef = matches[0].featureRef;
        }
        if (!this.productionRef)
            throw new Error('本工作台没有进入生产讲解');
        if (action === 'exit' && this.productionOwner && this.productionOwner !== options.owner)
            return { released: false };
        const ref = this.productionRef;
        if (action === 'enter') this.productionOwner = options.owner;
        try {
            const result = await this.request('production', { action, featureRef: ref, owner: options.owner }, options.signal);
            if (action === 'enter' && (this.productionOwner !== options.owner || this.productionRef !== ref)) throw new Error('生产控制权已转移，请重新操作');
            if (action === 'exit' && this.productionRef === ref && (!this.productionOwner || this.productionOwner === options.owner)) { this.productionOwner = ''; this.productionRef = ''; }
            return result;
        } catch (error) {
            if (action === 'enter' && this.productionOwner === options.owner) this.releaseProduction(options.owner);
            throw error;
        }
    }
    async readDetails(section = 'all', signal = this.abort.signal) {
        if (this.state.workspace === 'production') {
            const featureRef = this.productionRef, sessionId = this.state.context?.sessionId, version = this.state.context?.version;
            if (!featureRef)
                throw new Error('本工作台没有进入生产讲解');
            const data = await this.request('production', { action: 'inspect', featureRef }, signal);
            if (featureRef !== this.productionRef || this.state.workspace !== 'production' || sessionId !== this.state.context?.sessionId || version !== this.state.context?.version)
                throw new Error('生产讲解实例或会话已切换，请重新读取');
            const matches = data.sources.filter((item: any) => item.featureRef === featureRef);
            if (matches.length !== 1 || !matches[0].status.ready || !matches[0].catalog)
                throw new Error('请绑定唯一且已就绪的生产讲解实例');
            const source = matches[0];
            if (!sessionId || source.status.sessionId !== sessionId)
                throw new Error('等待当前会话的生产讲解');
            return { ...source.status, stages: source.catalog.stages, branches: source.catalog.branches };
        }
        if (this.state.workspace === 'dashboard') {
            const dashboard = this.state.data?.dashboard;
            if (!dashboard?.ready)
                throw new Error('看板数据尚未就绪');
            if (section === 'all')
                return dashboard;
            if (section === 'metrics')
                return dashboard.metric ? [dashboard.metric] : dashboard.groups.flatMap(group => group.metrics);
            if (section === 'trend') {
                if (!dashboard.trend)
                    throw new Error('请先打开可点击的看板指标');
                return dashboard.trend;
            }
            throw new Error('看板详情不提供对象任务、记录或异常；请切换运行或工序工作区');
        }
        if (!this.state.selectedId)
            throw new Error('请先选择实际对象');
        const details = await this.request('industrial', { action: 'details', ref: this.state.selectedId, query: { ...this.query(), origin: this.state.workspace === 'operations' ? 'operations' : 'business' } }, signal);
        if (!details.ready)
            throw new Error('对象详情尚未就绪');
        this.state.details = details;
        this.bindings.apply(this.state);
        if (section === 'all')
            return details;
        return section === 'metrics' ? details.entity?.metrics || [] : details[section === 'records' && this.state.workspace === 'operations' ? 'inspections' : section];
    }
    async select(ref: string, options: IndustrialActionOptions, route = true) {
        const item = this.object(ref);
        if (this.state.workspace === 'operations') {
            const kind = ['drone', 'robot'].includes(item.type) ? 'patrol' : 'tracker';
            const { source, assertCurrent } = await this.waitSelectableSource(kind, item.id, options);
            assertCurrent();
            await this.deps.workbenches.withIndustrialWorkbenchSelection(this.deps.scope(), source.ref, item.id, options, () => this.request('industrial', { action: 'visual', visual: { action: 'select', kind, featureRef: source.ref, entityRef: item.id } }, options.signal));
            assertCurrent();
        }
        else
            await this.process('select', { ref: item.id }, options.signal);
        this.state.selectedId = item.id;
        this.state.metricRef = '';
        await this.readDetails();
        if (route)
            await this.syncRoute();
        this.deps.changed();
        return item;
    }
    private waitSelectableSource(kind: 'tracker' | 'patrol', entityRef: string, options: IndustrialActionOptions) {
        options.signal.throwIfAborted();
        const sceneId = this.deps.sceneId(), generation = this.generation, scope = JSON.stringify(this.deps.scope()), lifecycle = this.abort.signal;
        const identity = (context: WorkspaceState['context']) => JSON.stringify([context?.businessProjectId, context?.mode, context?.sessionId, context?.version, context?.sessionState?.configVersion, context?.sessionState?.generation]);
        const expected = identity(this.state.context);
        const actor = readEditorStorage('accessToken', '', this.deps.storage);
        const assertCurrent = () => {
            options.signal.throwIfAborted();
            if (this.disposed || lifecycle.aborted || generation !== this.generation || sceneId !== this.deps.sceneId() || scope !== JSON.stringify(this.deps.scope()) || this.state.workspace !== 'operations')
                throw new Error('工作台场景已变化，请重新操作');
            if (actor !== readEditorStorage('accessToken', '', this.deps.storage))
                throw new Error('登录身份已变化，请重新选择');
            if (this.state.context?.phase === 'ready' && identity(this.state.context) !== expected)
                throw new Error('业务会话或事实代次已变化，请重新选择');
        };
        const configured = this.deps.option()[kind === 'patrol' ? 'patrolRef' : 'trackerRef'];
        const sources = (this.state.controls?.[kind === 'patrol' ? 'patrols' : 'trackers'] || []).filter(source => !configured || source.ref === configured);
        if (sources.length !== 1)
            throw new Error('请选择唯一的运行空间功能');
        const featureRef = sources[0].ref;
        return new Promise<{
            source: VisualSource;
            assertCurrent: () => void;
        }>((resolve, reject) => {
            let settled = false, poll: ReturnType<typeof setTimeout> | undefined;
            const finish = (error?: unknown, source?: VisualSource) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(deadline);
                clearTimeout(poll);
                options.signal.removeEventListener('abort', aborted);
                lifecycle.removeEventListener('abort', reset);
                if (error)
                    reject(error);
                else
                    resolve({ source: source!, assertCurrent });
            };
            const aborted = () => finish(options.signal.reason || new Error('对象选择已停止'));
            const reset = () => finish(new Error('工作台场景已变化，请重新操作'));
            const check = async () => {
                try {
                    assertCurrent();
                    const current: IndustrialControlSnapshot = await this.request('industrial', { action: 'controls' }, options.signal);
                    if (settled)
                        return;
                    assertCurrent();
                    if (current.context.phase === 'error' || current.context.phase === 'disabled')
                        throw new Error(current.context.message || '工业运行不可用');
                    if (current.context.phase === 'ready') {
                        if (identity(current.context) !== expected)
                            throw new Error('业务会话或事实代次已变化，请重新选择');
                        const matches = current[kind === 'patrol' ? 'patrols' : 'trackers'].filter(source => source.ref === featureRef);
                        if (matches.length !== 1)
                            throw new Error('运行空间功能已变化，请重新选择');
                        const source = matches[0];
                        if (source.status.error)
                            throw new Error(source.status.error);
                        const entity = source.status.visibility?.entities.find(entity => entity.id === entityRef);
                        if (entity && (entity.sourceVisible === false || entity.categoryVisible === false || entity.manualVisible === false || entity.filtered))
                            throw new Error('对象当前被隐藏或筛除，不能选择');
                        if (source.status.ready && source.status.visibility && !entity)
                            throw new Error('目标不在当前运行空间功能中');
                        // 图层联动与可见帧分别提交；只认实际选择条件，不重试产生副作用的选择调用。
                        if (source.status.ready && entity?.visible) {
                            this.state.controls = current;
                            finish(undefined, source);
                            return;
                        }
                    }
                    poll = setTimeout(() => { void check(); }, 50);
                }
                catch (error) {
                    finish(error);
                }
            };
            const deadline = setTimeout(() => finish(new Error('等待运行对象可选择状态超时，请检查图层和场景绑定')), 10000);
            options.signal.addEventListener('abort', aborted, { once: true });
            lifecycle.addEventListener('abort', reset, { once: true });
            void check();
        });
    }
    private favoriteKey() { return JSON.stringify(['industrial-workspace-favorites', this.deps.scope(), this.state.process, this.state.context?.sessionState?.configVersion || '']); }
    private readFavorites() {
        try {
            const value = JSON.parse(this.deps.storage.getItem(this.favoriteKey()) || '[]');
            this.state.favorites = Array.isArray(value) ? value.filter(ref => typeof ref === 'string') : [];
        }
        catch {
            this.state.favorites = [];
        }
    }
    async monitor(action: string, params: Record<string, any>, options: IndustrialActionOptions) {
        const targets = this.bindings.require(this.state, 'monitor');
        if (targets.length !== 1)
            throw new Error('监控组件引用不唯一');
        const id = targets[0].component.id;
        const sceneRef = this.deps.sceneId(), generation = this.generation;
        this.bindings.patch(targets[0].component, { tourIntervalSeconds: 4, sceneRef, dataMode: 'bound', interactionScope: this.deps.option().interactionScope });
        let value: unknown, native: ReturnType<WorkspaceDependencies['nativeControls']['get']> = null;
        try {
            if (action !== 'close') {
                if (this.state.workspace === 'dashboard' && this.state.dialog === 'metric')
                    this.closeDashboard();
                const previous = this.monitorRoutes.get(options.owner);
                if (previous?.componentId !== id || previous.sceneRef !== sceneRef || previous.signal !== options.signal) {
                    previous?.release();
                    this.monitorRoutes.set(options.owner, { componentId: id, sceneRef, signal: options.signal, release: this.deps.nativeControls.request(id, sceneRef, options.signal) });
                }
                this.bindings.panel(this.state, 'monitor', true);
                this.deps.setLayer(workspaceLayers.monitor);
                this.deps.changed();
            }
            if (action !== 'close')
                native = await this.deps.nativeControls.wait(id, sceneRef, options.signal);
            if (this.disposed || generation !== this.generation || sceneRef !== this.deps.sceneId() || this.deps.current?.() === false)
                throw new Error('监控目标场景已切换');
            value = action === 'close' && !this.deps.nativeControls.get(id, sceneRef) ? { closed: true } : await this.deps.nativeControls.execute(id, sceneRef, action, params, options);
            options.signal.throwIfAborted();
            if (this.disposed || generation !== this.generation || sceneRef !== this.deps.sceneId() || this.deps.current?.() === false)
                throw new Error('监控目标场景已切换');
        }
        catch (error) {
            if (this.disposed || generation !== this.generation || this.deps.current?.() === false) native?.releaseOwner?.(options.owner);
            if (!this.disposed && generation === this.generation) {
                this.releaseMonitorRoutes(id, sceneRef);
                this.bindings.panel(this.state, 'monitor', false);
                this.deps.setLayer(workspaceLayers[this.state.workspace]);
                this.deps.changed();
            }
            throw error;
        }
        if (action !== 'close') {
            this.deps.setLayer(workspaceLayers.monitor);
            this.state.dialog = 'monitor';
        } else {
            this.releaseMonitorRoutes(id, sceneRef);
            for (const [owner, componentId] of this.monitorOwners) if (componentId === id) this.monitorOwners.delete(owner);
            this.bindings.panel(this.state, 'monitor', false);
            this.deps.setLayer(workspaceLayers[this.state.workspace]);
        }
        if (action === 'tour' && params.enabled)
            this.monitorOwners.set(options.owner, id);
        if (action === 'tour' && !params.enabled)
            this.monitorOwners.delete(options.owner);
        return value;
    }
    private releaseMonitorRoutes(componentId?: string, sceneRef?: string) {
        for (const [owner, route] of this.monitorRoutes) {
            if (componentId && (route.componentId !== componentId || route.sceneRef !== sceneRef)) continue;
            route.release(); this.monitorRoutes.delete(owner);
        }
    }
    stopTour(owner?: string) {
        if (owner && this.state.tour.owner !== owner)
            return;
        if (this.timer)
            clearInterval(this.timer);
        this.timer = null;
        this.state.tour.enabled = false;
        this.state.tour.owner = '';
    }
    stopTours(owner?: string) {
        this.stopTour(owner);
        for (const [leaseOwner, id] of this.monitorOwners) {
            if (owner && leaseOwner !== owner)
                continue;
            this.deps.nativeControls.get(id, this.deps.sceneId())?.releaseOwner?.(leaseOwner);
            this.monitorOwners.delete(leaseOwner);
        }
    }
    async stepTour(kind: 'monitor' | 'inspection', options: IndustrialActionOptions) {
        if (kind === 'monitor')
            return this.monitor('stepTour', {}, options);
        const points = await this.process('checkpoints', {}, options.signal);
        if (!Array.isArray(points) || !points.length)
            throw new Error('当前工序没有已配置的巡览检查点');
        const index = (this.state.tour.index + 1) % points.length;
        const result = await this.process('checkpoint', { index }, options.signal);
        this.state.tour.index = index;
        return result;
    }
    async setTour(kind: 'monitor' | 'inspection', enabled: boolean, options: IndustrialActionOptions) {
        this.stopTours();
        if (kind === 'monitor')
            return this.monitor('tour', { enabled, intervalSeconds: 4 }, options);
        if (!enabled)
            return { enabled: false };
        await this.stepTour(kind, options);
        this.state.tour = { enabled: true, kind, index: this.state.tour.index, owner: options.owner };
        this.timer = setInterval(() => {
            if (this.tourRunning || !this.state.tour.enabled || !this.ready())
                return;
            this.tourRunning = true;
            const generation = this.generation;
            void this.stepTour(kind, options).catch(error => { if (generation === this.generation && this.ready()) { this.state.error = error.message; this.stopTour(options.owner); } }).finally(() => { this.tourRunning = false; this.deps.changed(); });
        }, 4000);
        return { enabled: true, intervalSeconds: 4 };
    }
    async execute(action: string, params: Record<string, any>, options: IndustrialActionOptions, route = true): Promise<any> {
        if (this.refreshing)
            await this.refreshing;
        options.signal.throwIfAborted();
        if (!this.ready())
            throw new Error(this.state.error || '工作台尚未就绪');
        let value: any;
        const s = this.state;
        switch (action) {
            case 'navigate_cockpit': {
                const pages: NonNullable<WorkspaceOption['cockpitPages']> = this.deps.option().cockpitPages?.length ? this.deps.option().cockpitPages! : [{ label: this.deps.option().heading, action: 'overview' }];
                const page = Number.isInteger(params.index) ? pages[params.index] : undefined;
                if (!page || page.disabled)
                    throw new Error(page?.disabled ? '该导航项已禁用' : '驾驶舱导航项不存在');
                if (page.action === 'monitor') {
                    value = await this.monitor('filters', { mode: 'all', keyword: '', area: '' }, options);
                    break;
                }
                if (!['overview', 'business'].includes(page.action))
                    throw new Error('驾驶舱导航入口无效');
                if (s.dialog || s.cadActive)
                    await this.execute('close_dialog', {}, options, false);
                value = await this.activate(page.action === 'business' ? 'business' : 'operations', page.action === 'business' ? page.process : undefined, options, route);
                break;
            }
            case 'set_camera_preset': {
                if (!['overview', 'detail'].includes(params.preset))
                    throw new Error('未知厂区视角');
                if (this.productionRef && this.productionOwner === options.owner) {
                    await this.request('production', { action: 'exitFollow', featureRef: this.productionRef, owner: options.owner }, options.signal);
                    await this.request('production', { action: 'setMode', mode: 'overview', featureRef: this.productionRef, owner: options.owner }, options.signal);
                }
                const ref = this.deps.option().cameraPresetRefs?.[params.preset as 'overview' | 'detail'];
                if (!ref && params.preset === 'overview')
                    value = await this.request('control', { type: 'overview' }, options.signal);
                else {
                    if (!ref)
                        throw new Error('请配置该预设对应的已有保存视角');
                    const scene = await this.request('control', { type: 'inspect' }, options.signal);
                    if (scene.views.filter((view: any) => view.ref === ref).length !== 1)
                        throw new Error('保存视角引用不存在或不唯一');
                    value = await this.request('control', { type: 'view', ref }, options.signal);
                }
                break;
            }
            case 'set_animations':
                value = await this.process('animations', { enabled: params.enabled }, options.signal);
                break;
            case 'set_panel': {
                const { panel, opened } = params;
                if (panel === 'monitor') {
                    value = await this.monitor(opened ? 'filters' : 'close', opened ? { mode: 'all', keyword: '', area: '' } : {}, options);
                    break;
                }
                const sidebar = s.workspace === 'dashboard' && (panel === 'left' || panel === 'right');
                if (opened && !sidebar && s.dialog === 'monitor')
                    await this.monitor('close', {}, options);
                if (s.workspace === 'dashboard' && panel === 'details') {
                    if (opened) {
                        this.bindings.panel(s, 'trend', true);
                        if (s.sceneOnly)
                            this.bindings.sceneOnly(s, false);
                        s.dialog = 'metric';
                        this.dashboardOwner = options.owner;
                        s.activePanels.details = true;
                    }
                    else if (s.dialog === 'metric')
                        this.closeDashboard();
                    value = { opened };
                    break;
                }
                if (sidebar && !opened) {
                    const groups = new Set(this.bindings.entries(s, panel).map(binding => binding.groupRef));
                    const selectedGroup = s.data?.dashboard?.groups.find(group => group.metrics.some(metric => metric.ref === s.dashboardMetricRef));
                    // 源侧栏卸载时关闭所属指标弹窗，重开常驻趋势则回到首个页签。
                    if (selectedGroup && groups.has(selectedGroup.id))
                        this.closeDashboard();
                    for (const group of groups)
                        if (group)
                            delete s.dashboardSeries[group];
                }
                value = this.bindings.panel(s, panel, opened);
                break;
            }
            case 'read_details':
                value = await this.readDetails(params.section, options.signal);
                break;
            case 'open_entity_metric': {
                this.bindings.require(s, 'trend');
                const entity = this.object(s.selectedId);
                if (!entity.metrics?.some(metric => metric.id === params.metricRef))
                    throw new Error('指标不属于所选对象');
                s.metricRef = params.metricRef;
                value = await this.readDetails();
                this.bindings.panel(s, 'trend', true);
                s.dialog = 'metric';
                break;
            }
            case 'set_trend_days':
                if (![7, 30].includes(params.days))
                    throw new Error('业务趋势仅支持 7 天或 30 天');
                if (s.workspace === 'dashboard') {
                    value = await this.openDashboardMetric(s.dashboardMetricRef, options, params.days);
                    break;
                }
                s.days = params.days;
                value = await this.readDetails();
                break;
            case 'set_dashboard_series': {
                if (s.workspace !== 'dashboard' || !s.data?.dashboard?.ready)
                    throw new Error('当前未进入指标看板');
                const group = dashboardGroup(s.data.dashboard, params.groupRef);
                const section = group.seriesGroups.find(item => item.name === params.seriesGroupRef);
                if (!section)
                    throw new Error('主趋势 tab 不属于该来源组');
                for (const series of section.series) {
                    const targets = this.bindings.entries(s, 'trend').filter(binding => binding.groupRef === group.id && binding.seriesGroupRef === section.name && binding.seriesRef === series.name);
                    if (targets.length !== 1)
                        throw new Error('主趋势 tab 的系列未完整绑定到唯一 LineCommon');
                    this.bindings.target(targets[0]);
                }
                s.dashboardSeries[group.id] = params.seriesGroupRef;
                value = { groupRef: group.id, seriesGroupRef: params.seriesGroupRef };
                break;
            }
            case 'select_object':
                value = await this.select(params.id, options);
                break;
            case 'set_scene_only':
                this.bindings.sceneOnly(s, params.enabled);
                value = { enabled: s.sceneOnly };
                break;
            case 'set_filters': {
                const categoryChanged = s.workspace === 'operations' && params.category !== undefined && params.category !== s.category;
                if (params.clearSearch)
                    s.keyword = '';
                else if (params.keyword !== undefined)
                    s.keyword = params.keyword;
                if (params.clearArea)
                    s.area = '';
                else if (params.area !== undefined)
                    s.area = params.area;
                for (const key of ['category', 'onlyIssues', 'inspectionKind'] as const)
                    if (params[key] !== undefined)
                        (s as any)[key] = params[key];
                if (s.workspace === 'operations') {
                    if (params.category !== undefined || params.inspectionKind !== undefined) {
                        const sources = (['tracker', 'patrol'] as const).map(kind => {
                            const configured = this.deps.option()[kind === 'tracker' ? 'trackerRef' : 'patrolRef'];
                            const matches = (s.controls?.[kind === 'tracker' ? 'trackers' : 'patrols'] || []).filter(item => !configured || item.ref === configured);
                            if (matches.length !== 1)
                                throw new Error(`请选择唯一的 ${kind} 运行组件`);
                            return { kind, ref: matches[0].ref };
                        });
                        for (const source of sources)
                            await this.request('industrial', { action: 'visual', visual: { action: 'category', kind: source.kind, featureRef: source.ref, category: source.kind === 'patrol' && s.category === 'inspection' && s.inspectionKind !== 'all' ? s.inspectionKind : s.category } }, options.signal);
                        if (categoryChanged) {
                            for (const source of sources)
                                await this.request('industrial', { action: 'visual', visual: { action: 'clearSelection', kind: source.kind, featureRef: source.ref } }, options.signal);
                            s.selectedId = '';
                            s.metricRef = '';
                            s.details = null;
                            if (s.dialog === 'monitor')
                                await this.monitor('close', {}, options);
                            this.bindings.closePanels(s);
                            this.deps.setLayer(workspaceLayers.operations);
                            if (route)
                                await this.syncRoute();
                        }
                    }
                }
                else
                    await this.process('filters', { filters: { keyword: s.keyword, area: s.area, onlyIssues: s.onlyIssues, hiddenIds: s.hiddenIds } }, options.signal);
                await this.refresh();
                value = { keyword: s.keyword, area: s.area, category: s.category, onlyIssues: s.onlyIssues, inspectionKind: s.inspectionKind };
                break;
            }
            case 'set_feature': {
                const feature = s.data?.features?.find(item => item.id === params.feature || item.name === params.feature);
                if (!feature)
                    throw new Error('功能不属于当前工序');
                await this.process('view', { view: { processId: s.process, feature: feature.id } }, options.signal);
                s.feature = feature.id;
                s.details = null;
                await this.refresh();
                if (route)
                    await this.syncRoute();
                value = feature;
                break;
            }
            case 'set_favorite': {
                const entity = this.object(s.selectedId);
                s.favorites = params.enabled ? [...new Set([...s.favorites, entity.id])] : s.favorites.filter(id => id !== entity.id);
                this.deps.storage.setItem(this.favoriteKey(), JSON.stringify(s.favorites));
                await this.refresh();
                value = { id: entity.id, enabled: params.enabled };
                break;
            }
            case 'set_tour':
                value = await this.setTour(params.kind, params.enabled, options);
                break;
            case 'step_tour':
                value = await this.stepTour(params.kind, options);
                break;
            case 'focus_area': {
                const members = this.getObjects().filter(item => item.area === params.area && item.position);
                if (!members.length)
                    throw new Error('当前工序没有该区域的可定位对象');
                await this.process('filters', { filters: { ...this.query(), area: params.area } }, options.signal);
                value = await this.process('expandArea', { area: params.area }, options.signal);
                s.area = params.area;
                await this.refresh();
                break;
            }
            case 'reset_labels':
                value = await this.process('resetLabels', {}, options.signal);
                break;
            case 'select_record': {
                const records = s.workspace === 'operations' ? s.details?.inspections || [] : s.details?.records || s.data?.records || [], record = records[params.index];
                if (!Number.isInteger(params.index) || !record)
                    throw new Error('来源记录不存在');
                if (s.workspace === 'operations') {
                    s.notice = [record.result, record.time, record.note].filter(Boolean).join(' · ');
                    value = record;
                    break;
                }
                const activeLink = record.fromId && record.toId ? { fromId: record.fromId, toId: record.toId } : null;
                if (activeLink)
                    await this.select(record.fromId, options);
                await this.process('view', { view: { activeLink } }, options.signal);
                s.notice = [record.label, record.time, record.batch].filter(Boolean).join(' · ');
                value = record;
                break;
            }
            case 'open_monitor': {
                const entity = this.object(s.selectedId);
                const details = await this.readDetails();
                const refs = details.cameraRefs || [];
                if (refs.length > 1) {
                    value = await this.monitor('showRelated', { refs }, options);
                    break;
                }
                const snapshot = await this.request('cameraBrowser', { action: 'snapshot' }, options.signal);
                let camera = snapshot.sources.find((item: any) => item.ref === entity.id);
                if (!camera && refs.length === 1)
                    camera = snapshot.sources.find((item: any) => item.ref === refs[0]);
                if (!camera) {
                    const related = snapshot.sources.filter((item: any) => item.linkedEntityIds.includes(entity.sourceEntityId || entity.entityId || entity.id) || item.associatedObjectRefs.includes(entity.id));
                    if (related.length === 1)
                        camera = related[0];
                    else if (s.workspace === 'operations') {
                        const nearby = await this.request('cameraBrowser', { action: 'nearby', entityRef: entity.id, currentRef: '', manualRef: '' }, options.signal);
                        camera = snapshot.sources.find((item: any) => item.ref === nearby.selectedRef);
                    }
                }
                if (!camera)
                    throw new Error('所选对象没有唯一关联监控，请在摄像头浏览器选择');
                value = await this.monitor('select', { ref: camera.ref, play: true }, options);
                this.deps.setLayer(workspaceLayers.monitor);
                s.dialog = 'monitor';
                break;
            }
            case 'close_dialog':
                if (s.cadActive) {
                    value = await this.exitCad(options);
                    break;
                }
                if (s.dialog === 'monitor')
                    await this.monitor('close', {}, options);
                else if (s.workspace === 'dashboard')
                    this.closeDashboard();
                else {
                    this.bindings.closePanels(s);
                    this.deps.setLayer(workspaceLayers[s.workspace]);
                }
                value = { closed: true };
                break;
            case 'enter_cad':
                value = await this.enterCad(options);
                break;
            case 'exit_cad':
                value = await this.exitCad(options);
                break;
            case 'open_dashboard_metric': {
                if (s.workspace === 'dashboard') {
                    value = await this.openDashboardMetric(params.metric, options);
                    break;
                }
                this.bindings.require(s, 'trend');
                const rows = s.data?.summary?.filter(item => item.ref === params.metric || item.name === params.metric) || [];
                if (rows.length !== 1 || !rows[0].entityRef || !rows[0].ref)
                    throw new Error('指标不属于当前工作台或缺少来源映射');
                const metric = rows[0];
                const details = await this.request('industrial', { action: 'details', ref: metric.entityRef, query: { processId: s.process, origin: 'business', metricRef: metric.ref, days: s.days } }, options.signal);
                if (!details.ready || !details.trend)
                    throw new Error('来源指标趋势尚未就绪');
                s.details = details;
                s.metricRef = metric.ref!;
                s.selectedId = metric.entityRef!;
                this.bindings.panel(s, 'trend', true);
                s.dialog = 'metric';
                value = details;
                break;
            }
            case 'open_process_detail': {
                if (s.workspace === 'production') {
                    const featureRef = this.productionRef;
                    if (params.featureRef !== undefined && params.featureRef !== featureRef)
                        throw new Error('生产讲解实例已切换，请重新选择');
                    const source = await this.request('production', { action: 'inspect' }, options.signal);
                    if (featureRef !== this.productionRef || s.workspace !== 'production')
                        throw new Error('生产讲解实例已切换，请重新选择');
                    const matches = source.sources.filter((item: any) => item.featureRef === featureRef);
                    const status = matches.length === 1 ? matches[0].status : null;
                    const data = status?.phase === 'chapter' ? status.data : null;
                    if (!data?.processId || !data.entityRef)
                        throw new Error('当前章节或支路的关联工序尚未就绪');
                    await this.activate('business', data.processId, options);
                    value = await this.select(data.entityRef, options);
                }
                else {
                    this.bindings.require(s, 'details');
                    value = await this.readDetails();
                    this.bindings.panel(s, 'details', true);
                    s.dialog = 'details';
                }
                break;
            }
            default: throw new Error(`工作台不支持操作 ${action}`);
        }
        options.signal.throwIfAborted();
        this.bindings.apply(s);
        this.deps.changed();
        return value;
    }
    async changeCommand(command: Record<string, any>, route = true, signal = this.abort.signal) { await this.request('industrial', { action: 'command', command }, signal); this.factsKey = ''; await this.refresh(); signal.throwIfAborted(); if (route)
        await this.syncRoute(); }
    private async openDashboardMetric(ref: string, options: IndustrialActionOptions, days = this.state.dashboardDays) {
        const metric = resolveDashboardMetric(this.state.data?.dashboard, ref);
        this.bindings.dashboardTrend(this.state, metric.ref);
        if (this.state.dialog === 'monitor')
            await this.monitor('close', {}, options);
        const version = ++this.dashboardVersion;
        const data = await this.request('industrial', { action: 'workspace', query: { ...this.query(), dashboardMetricRef: metric.ref, dashboardDays: days } }, options.signal);
        options.signal.throwIfAborted();
        if (version !== this.dashboardVersion || this.state.workspace !== 'dashboard')
            throw new Error('看板选择已更换，本次回执已取消');
        if (!data.ready || data.sessionId !== this.state.context?.sessionId || data.version !== this.state.context?.version || this.state.context?.mode === 'remote' && !data.factsReady || data.dashboard?.metric?.ref !== metric.ref || !data.dashboard.trend)
            throw new Error('等待当前会话的看板趋势');
        this.state.data = data;
        this.state.dashboardMetricRef = metric.ref;
        this.state.dashboardDays = days;
        this.state.dialog = 'metric';
        this.dashboardOwner = options.owner;
        if (this.state.sceneOnly)
            this.bindings.sceneOnly(this.state, false);
        this.state.activePanels.details = true;
        this.bindings.panel(this.state, 'left', true);
        this.bindings.panel(this.state, 'right', true);
        this.bindings.panel(this.state, 'trend', true);
        return data.dashboard;
    }
    private closeDashboard(preserveSidePanels = true) {
        this.bindings.closePanels(this.state, preserveSidePanels);
        this.dashboardVersion++;
        this.dashboardOwner = '';
        this.state.dashboardMetricRef = '';
        this.state.dialog = '';
        this.state.activePanels.details = false;
        this.state.activePanels.trend = false;
        if (this.state.data?.dashboard)
            this.state.data = { ...this.state.data, dashboard: { ...this.state.data.dashboard, metric: null, trend: null } };
    }
    isObjectVisible(ref: string) {
        const id = this.object(ref).id;
        return this.ready() && (this.state.workspace === 'operations' ? this.operationVisible(id) : (this.state.data?.entities || []).some(entity => entity.id === id));
    }
    async setObjectVisible(ref: string, visible: boolean) {
        const entity = this.object(ref);
        if (this.state.workspace === 'operations') {
            const sources = this.operationSources().filter(({ source }) => source.status.visibility!.entities.some(item => item.id === entity.id));
            if (sources.length !== 1)
                throw new Error('运行实体的显示实例不存在或不唯一');
            const { kind, source } = sources[0], owner = `${this.visibilityOwner}:manual`;
            this.visibilityTargets.set(`${kind}:${source.ref}:${owner}`, { sceneId: this.deps.sceneId(), kind, featureRef: source.ref, owner });
            this.state.controls = await this.request('industrial', { action: 'visual', visual: { action: 'entityVisibility', kind, featureRef: source.ref, entityRef: entity.id, visible, owner } });
            await this.refresh();
            return;
        }
        if (this.state.workspace !== 'business')
            throw new Error('对象显隐需要对应三维功能的控制入口');
        const hiddenIds = visible ? this.state.hiddenIds.filter(id => id !== entity.id) : [...new Set([...this.state.hiddenIds, entity.id])];
        await this.process('filters', { filters: { hiddenIds } });
        this.state.hiddenIds = hiddenIds;
        await this.refresh();
    }
    private releaseProduction(owner: string) {
        if (this.productionOwner !== owner) return;
        const ref = this.productionRef, previousError = this.state.error.startsWith('生产讲解释放失败：') ? this.state.error : '';
        this.productionOwner = ''; this.productionRef = '';
        void this.deps.releaseProduction(owner).then(() => {
            if (previousError && this.state.error === previousError && !this.disposed && this.deps.current?.() !== false) { this.state.error = ''; this.deps.changed(); }
        }).catch(error => {
            if (!this.disposed && this.deps.current?.() !== false && !this.productionOwner) {
                this.productionOwner = owner; this.productionRef = ref; this.state.error = `生产讲解释放失败：${(error as Error).message}`; this.deps.changed();
            } else console.error('生产讲解释放失败', error);
        });
    }
    releaseOwner(owner: string) {
        this.monitorRoutes.get(owner)?.release();
        this.monitorRoutes.delete(owner);
        if (this.dashboardOwner === owner) {
            this.closeDashboard();
            this.bindings.apply(this.state);
            this.deps.changed();
        }
        this.stopTours(owner);
        this.releaseProduction(owner);
    }
    invalidate() {
        this.stopTours();
        this.generation++;
        this.abort.abort();
        this.abort = new AbortController();
        this.refreshing = null;
        this.factsKey = '';
        this.state.pending = true;
        this.state.data = null;
        this.state.details = null;
        this.state.context = null;
        this.state.controls = null;
        this.state.error = '';
        try { this.bindings.apply(this.state); }
        catch (error) { this.state.error = (error as Error).message; }
        this.deps.changed();
    }
    reset() {
        this.releaseMonitorRoutes();
        this.closeDashboard(false);
        this.state.dashboardSeries = {};
        this.state.dashboardDays = this.deps.option().dashboardDays || 30;
        this.releaseVisibility();
        this.visibilityOwner = `workspace-filter:${++visibilitySequence}`;
        this.stopTours();
        this.generation++;
        this.abort.abort();
        this.abort = new AbortController();
        this.refreshing = null;
        this.factsKey = '';
        this.state.pending = true;
        this.state.data = null;
        this.state.details = null;
        this.state.context = null;
        this.state.controls = null;
        this.state.visibilityRefs = undefined;
        this.state.selectedId = '';
        this.state.metricRef = '';
        this.state.hiddenIds = [];
        this.state.favorites = [];
        this.state.process = this.deps.option().process || '';
        this.state.feature = this.deps.option().feature || '';
        this.bindings.restore();
        this.state.cadActive = false;
        this.state.activePanels = {};
        this.state.dialog = '';
    }
    dispose() {
        this.releaseMonitorRoutes();
        this.closeDashboard(false);
        this.releaseVisibility();
        if (this.productionOwner)
            this.releaseOwner(this.productionOwner);
        for (const owner of [...this.monitorOwners.keys()])
            this.releaseOwner(owner);
        this.stopTour();
        this.disposed = true;
        this.generation++;
        this.abort.abort();
        this.bindings.dispose();
    }
}
