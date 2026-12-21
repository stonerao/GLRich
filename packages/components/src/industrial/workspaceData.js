import { addBusinessDays, businessDateAt, businessTimestampMs, cameraAssociatedObjects, cameraPlayable, nearbyCameraSelection, filterBusinessEntities } from '@w3d/industrial';

const clone = value => structuredClone(value);

/** 工业工作台只在 SDK 中采样；二维宿主提供服务器事实，不另造业务规则。 */
export class IndustrialWorkspaceData {
    constructor(runtime) {
        this.runtime = runtime;
        this.facts = null;
    }

    reset() {
        this.facts = null;
        this.runtime.scene.getRuntimeService('processSpace')?.clearBusinessState();
    }

    /**
     * @param {{sessionId:string,version:number,tasks:any[],alarms:any[],inspections:any[]}} input
     */
    async setFacts(input) {
        const current = this.runtime.getSessionSnapshot();
        if (!current || input.sessionId !== current.state.sessionId || input.version !== current.version) return false;
        if (this.facts?.sessionId === input.sessionId && input.version < this.facts.version) return false;
        this.facts = clone(input);
        const alarms = Object.fromEntries(input.alarms.map(alarm => [alarm.id, clone(alarm)]));
        const spaceReceipt = await this.runtime.scene.getRuntimeService('processSpace')?.setBusinessState({
            sessionId: input.sessionId, version: input.version,
            tasks: clone(input.tasks), alarms, inspections: clone(input.inspections)
        });
        const latest = this.runtime.getSessionSnapshot();
        return spaceReceipt !== false && latest?.state.sessionId === input.sessionId && latest.version === input.version;
    }

    context() {
        const current = this.runtime.getSessionSnapshot();
        if (!current) return null;
        const { state, serverNowMs } = current;
        const timeZone = this.runtime.config.businessTimeZone;
        const factsReady = this.runtime.mode === 'sandbox' || this.facts?.sessionId === state.sessionId && this.facts.version === current.version;
        const facts = factsReady && this.facts ? this.facts : { tasks: [], alarms: [], inspections: [] };
        return {
            current, state, factsReady,
            query: {
                scenario: state.businessScenario, date: state.businessDate,
                today: businessDateAt(serverNowMs, timeZone), timeZone, nowMs: serverNowMs,
                alarms: Object.fromEntries(facts.alarms.map(alarm => [alarm.id, alarm])),
                inspections: facts.inspections,
                tasks: facts.tasks
            },
            facts
        };
    }

    /**
     * @param {{processId?:string,feature?:string,keyword?:string,area?:string,state?:string,onlyIssues?:boolean,hiddenIds?:string[],favorites?:string[],selectedRef?:string,metricRef?:string,days?:7|30,dashboardMetricRef?:string,dashboardDays?:7|30}} query
     */
    getWorkspace(query = {}) {
        const processes = this.runtime.profile.processes.map(item => ({
            ref: item.ref, name: item.name, shortName: item.source?.shortName || item.name,
            features: item.source?.features || [], routeRefs: item.routeRefs
        }));
        const context = this.context();
        if (!context) return clone({ ready: false, factsReady: false, processes, entities: [], allEntities: [] });
        const { profile } = this.runtime;
        const process = profile.processes.find(item => item.ref === (query.processId || 'yhloverview'));
        if (!process) throw new Error('工序不属于当前会话固定配置');
        const features = process.source?.features || [];
        const feature = query.feature || features[0]?.id || '';
        if (feature && !features.some(item => item.id === feature)) throw new Error('功能不属于当前工序');
        const sample = profile.sampleBusinessWorkspace({ ...context.query, processId: process.ref });
        const allEntities = sample.entities.map(entity => context.factsReady ? entity : {
            ...entity, taskCount: null, overdueCount: null, inspectionState: null
        });
        const entities = filterBusinessEntities(allEntities, process, { ...query, feature });
        const definitions = profile.config.rules.business.summaries[process.ref] || [];
        const definition = definitions.find((_, index) => query.metricRef === `summary:${process.ref}:${index}`);
        let selected;
        if (definition && query.selectedRef === definition.entityId) {
            const memberships = profile.processes.filter(item => item.entityRefs.includes(definition.entityId));
            if (memberships.length !== 1) throw new Error('汇总指标的实体所属工作区不唯一');
            selected = profile.sampleBusinessWorkspace({ ...context.query, processId: memberships[0].ref }).entities.find(item => item.id === definition.entityId);
            if (!selected) throw new Error('汇总指标实体不属于固定配置');
            if (!context.factsReady) selected = { ...selected, taskCount: null, overdueCount: null, inspectionState: null };
        } else selected = this.resolve(allEntities, query.selectedRef);
        const summary = profile.getSummary(process.ref, context.query.scenario, context.query.date, context.query.alarms, context.query).map((item, index) => ({
            ...item, ref: `summary:${process.ref}:${index}`, entityRef: definitions[index].entityId,
            metricRef: definitions[index].metricId, denominatorRef: definitions[index].denominatorId,
            factor: definitions[index].factor
        }));
        if (definition && selected && ![selected.id, selected.sourceEntityId].includes(definition.entityId)) throw new Error('汇总指标不属于所选对象');
        const metric = selected && this.metric(selected, definition?.metricId || query.metricRef);
        let trend = metric ? profile.getTrend(selected, metric, context.query.date, query.days || 7,
            context.query.scenario, context.query.alarms, context.query.inspections, context.query) : [];
        if (definition?.denominatorId && selected) {
            const denominator = profile.getTrend(selected, this.metric(selected, definition.denominatorId), context.query.date,
                query.days || 7, context.query.scenario, context.query.alarms, context.query.inspections, context.query);
            trend = trend.map((point, index) => ({ ...point, value: point.value === null || !denominator[index].value ? null
                : Number((point.value / denominator[index].value * definition.factor).toFixed(1)) }));
        }
        trend = trend.map((point, index) => {
            const date = addBusinessDays(context.query.date, -(trend.length - index - 1));
            return { ...point, label: point.time, date, timestamp: businessTimestampMs(date, context.query.timeZone) };
        });
        const last = trend.at(-1)?.value;
        const previous = trend.at(-2)?.value;
        const dayChange = typeof last === 'number' && typeof previous === 'number'
            ? Number((last - previous).toFixed(metric.value < 1 ? 4 : 2)) : null;
        const tasks = sample.tasks.filter(task => process.ref === 'yhloverview' || task.processId === process.ref);
        const alarms = allEntities.filter(entity => entity.alarm).map(entity => ({ ...entity.alarm,
            ...context.facts.alarms.find(alarm => alarm.id === entity.alarm.id)
        }));
        return clone({
            ready: true, factsReady: context.factsReady, sessionId: context.state.sessionId,
            version: context.current.version, factsVersion: this.facts?.version ?? null,
            date: context.query.date, scenario: context.query.scenario, today: context.query.today, timeZone: context.query.timeZone,
            historical: sample.historical, processes, process, features, feature, entities, allEntities, selected,
            dashboard: profile.sampleDashboard({ today: context.query.today, timeZone: context.query.timeZone, metricRef: query.dashboardMetricRef, days: query.dashboardDays }),
            summary,
            trend: metric ? { ...metric, ...(definition ? { id: query.metricRef, name: definition.name, unit: definition.unit } : {}), points: trend, dayChange, days: query.days || 7, domain: 'business', axisType: 'time' } : null,
            ledger: selected ? profile.getLedger(selected, context.query.date) : null,
            records: selected ? profile.getBusinessRecords(selected, feature, context.query.date) : [],
            tasks: context.factsReady ? tasks : null,
            alarms: context.factsReady ? alarms.map(alarm => ({ ...alarm,
                occurredAtMs: typeof alarm.occurredAt === 'string' ? businessTimestampMs(alarm.occurredAt, context.query.timeZone) : null
            })) : null,
            inspections: context.factsReady ? sample.inspections : null
        });
    }

    resolve(entities, ref) {
        if (!ref) return null;
        const matches = entities.filter(entity => entity.id === ref || entity.sourceEntityId === ref);
        if (matches.length !== 1) throw new Error(matches.length ? '对象引用不唯一' : '对象不属于当前工作台');
        return matches[0];
    }

    metric(entity, ref) {
        if (!ref) return entity.metrics?.[0] || null;
        const matches = entity.metrics.filter(item => item.id === ref || item.name === ref);
        if (matches.length !== 1) throw new Error(matches.length ? '指标引用不唯一' : '对象没有该指标');
        return matches[0];
    }

    relatedCameras(entity) {
        if (!entity?.position) return [];
        const sources = new Map(this.runtime.profile.cameraSources.map(point => [point.id, point]));
        const CameraPointManager = this.runtime.scene.componentManager?.registry?.get('CameraPointManager');
        for (const component of this.runtime.scene.componentManager?.components.values() || []) {
            if (!CameraPointManager || !(component instanceof CameraPointManager)) continue;
            for (const point of component.getPoints()) sources.set(point.id || point.cameraIndexCode, point);
        }
        const points = [...sources.entries()].map(([ref, point]) => ({
            ref, position: Array.isArray(point.position) ? point.position : [point.position.x, point.position.y, point.position.z],
            range: point.range ?? 35, linkedEntityIds: point.linkedEntityIds || [],
            protocol: point.source === 'demo' ? 'simulation' : 'file', connection: point.status === 'offline' ? 'offline' : 'unknown', url: point.streamUrl || ''
        })).filter(cameraPlayable);
        if (this.runtime.config.objects.some(item => item.ref === entity.id && item.kind === 'camera')) return points.some(point => point.ref === entity.id) ? [entity.id] : [];
        const object = { ...entity, type: entity.type || 'process', entityId: entity.sourceEntityId || entity.entityId || entity.id };
        return ['drone', 'robot'].includes(entity.type) ? nearbyCameraSelection(object, points).rows.map(row => row.point.ref)
            : points.filter(point => cameraAssociatedObjects(point, [object]).length).map(point => point.ref);
    }

    /**
     * @param {string} ref
     * @param {{origin?:'operations'|'business',processId?:string,feature?:string,metricRef?:string,days?:7|30}} query
     */
    getDetails(ref, query = {}) {
        const context = this.context();
        if (!context) return { ready: false, factsReady: false, entity: null };
        if (query.origin === 'business') {
            const memberships = this.runtime.profile.processes.filter(item => item.entityRefs.includes(ref));
            if (!query.processId && memberships.length !== 1) throw new Error(memberships.length ? '对象所属工作区不唯一' : '对象不属于业务工作区');
            const processId = query.processId || memberships[0].ref;
            const workspace = this.getWorkspace({ ...query, processId, selectedRef: ref });
            const entity = workspace.selected, identity = entity.sourceEntityId || entity.id;
            return {
                ...workspace, entity, cameraRefs: this.relatedCameras(entity),
                tasks: workspace.tasks?.filter(task => task.entityId === identity) ?? null,
                alarms: workspace.alarms?.filter(alarm => alarm.entityId === identity || alarm.entityId === entity.id) ?? null,
                inspections: workspace.inspections?.filter(item => item.entityId === identity) ?? null
            };
        }
        const sample = this.runtime.profile.sampleSession(context.state, context.current.serverNowMs);
        const entity = this.resolve(sample.objects, ref);
        const metric = entity.type === 'device' ? this.metric(entity, query.metricRef || entity.metrics.find(item => item.id === 'vibration')?.id) : null;
        const end = Math.floor(sample.operations.seconds / 5) * 5;
        const points = [];
        if (metric) {
            const recovery = context.state.recovery[context.state.operationsScenario].filter(item => item.generation === context.state.generation);
            const commands = context.state.inspectionCommands.filter(item => item.generation === context.state.generation);
            for (let time = Math.max(0, end - 120); time <= end; time += 5) {
                const sampled = this.runtime.profile.sampleObjects(time, context.state.operationsScenario, recovery, commands).find(item => item.id === entity.id);
                points.push({ time, label: `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`, value: sampled?.metrics.find(item => item.id === metric.id)?.value ?? null });
            }
        }
        const identity = entity.inspectionTarget?.entityId || entity.entityId || entity.id;
        return clone({
            ready: true, factsReady: context.factsReady, sessionId: context.state.sessionId,
            version: context.current.version, entity,
            trend: metric ? { ...metric, points, duration: 120, domain: 'operations', axisType: 'category' } : null,
            cameraRefs: this.relatedCameras(entity),
            tasks: context.factsReady ? context.facts.tasks.filter(item => item.entityId === identity) : null,
            inspections: context.factsReady ? context.facts.inspections.filter(item => entity.type === 'drone' || entity.type === 'robot'
                ? item.inspectorId === entity.id : item.entityId === identity) : null,
            nearbyPeople: sample.objects.filter(item => item.type === 'person' && !item.offline).map(item => ({
                ...item, distance: Math.round(Math.hypot(item.position[0] - entity.position[0], item.position[2] - entity.position[2]))
            })).sort((a, b) => a.distance - b.distance).slice(0, 3)
        });
    }
}
