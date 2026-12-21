import { compileOperations } from './operations.js';
import { compileInspection } from './inspection.js';
import { compileBusiness } from './business.js';
import { compileProduction } from './production.js';
import { compileCameraSources } from './cameras.js';
import { compileDashboard } from './dashboard.js';
import { validateProfile, deepFreeze } from './validate.js';
import { sampleBusinessEntities, sampleBusinessWorkspace } from '../alumina/queries.js';
import { sampleSession as sampleSessionState } from '../session.js';

/**
 * @param {import('./config.js').IndustrialRuntimeConfig} configSnapshot
 * @returns {import('./types.js').CompiledIndustrialProfile}
 */
export function compileIndustrialProfile(configSnapshot) {
    const indexes = validateProfile(configSnapshot);
    const config = deepFreeze(structuredClone(configSnapshot));
    const objectIndex = new Map(config.objects.map(item => [item.ref, item]));
    // 只从快照构造运行目录；模块内的铝厂目录仅用于创建默认模板。
    const sourceObject = item => ({ ...item.source, id: item.ref, name: item.name, ...(item.position ? { position: item.position } : {}) });
    const sourceRoute = item => ({ ...item.source, id: item.ref, name: item.name, points: item.closed && item.points[0].some((value, index) => value !== item.points.at(-1)[index]) ? [...item.points, item.points[0]] : item.points });
    const objects = config.objects.map(item => ({ kind: item.kind, value: sourceObject(item) }));
    const byKind = kind => objects.filter(item => item.kind === kind).map(item => item.value);
    const routes = config.routes.filter(item => item.kind === 'road').map(sourceRoute);
    const allRoutes = new Map(config.routes.map(item => [item.ref, sourceRoute(item)]));
    const entities = byKind('process');
    const entitiesById = new Map(entities.map(item => [item.id, item]));
    const processEntities = byKind('area');
    const vehicles = byKind('vehicle');
    const personnel = byKind('person').map(item => { const { routeId, ...person } = item; return { ...person, points: allRoutes.get(routeId).points }; });
    const devices = byKind('device');
    const inspectors = byKind('inspection');
    const inspectionRoutes = config.routes.filter(item => item.source?.type === 'drone' || item.source?.type === 'robot').map(item => {
        const route = sourceRoute(item);
        return { ...route, observations: Object.fromEntries(Object.entries(route.observations).map(([index, observation]) => {
            const entity = entitiesById.get(observation.entityId);
            return [index, { entityId: entity.id, name: entity.name, position: entity.position, processId: entity.processId, ...observation }];
        })) };
    });
    const cameraPoints = byKind('camera');
    const cameraSources = compileCameraSources(cameraPoints);
    const catalog = deepFreeze({ vehicles, personnel, devices, inspectors, routes, inspectionRoutes, entities, processEntities, cameraPoints, cameraSources });
    const inspection = compileInspection(inspectors, inspectionRoutes, config.rules.inspection);
    const operations = compileOperations(catalog, config.rules.operations, inspection);
    const business = compileBusiness(entities, processEntities, cameraPoints, config.rules.business, config.businessTimeZone);
    const production = compileProduction(entities, config.rules.production, config.timeDomains.production.durationSeconds);
    const dashboard = compileDashboard(config.rules.dashboard);
    /** @param {import('../alumina/queries.js').BusinessQuery} input */
    function businessEntities(input) { return sampleBusinessEntities({ ...input, timeZone: config.businessTimeZone }, business); }
    /**
     * @param {string} ref
     * @param {Omit<import('../alumina/queries.js').BusinessQuery, 'processId'>} input
     */
    function getBusinessEntity(ref, input) {
        const object = objectIndex.get(ref);
        if (!object || !['process', 'area', 'camera'].includes(object.kind)) return undefined;
        const processId = indexes.memberships.get(ref);
        return businessEntities({ ...input, processId }).find(entity => entity.id === ref);
    }
    return Object.freeze({
        config, ...catalog, ...inspection, ...operations, ...business, ...production, ...dashboard,
        operationObjects: Object.freeze([...vehicles, ...personnel, ...devices, ...inspectors]),
        processes: config.processes,
        operationsRates: config.timeDomains.operations.rates,
        sampleSession: (state, nowMs) => {
            const snapshot = sampleSessionState(state, nowMs, { ...operations, inspectors, inspectionRoutes });
            return { ...snapshot, flow: production.sampleFlow(snapshot.production.seconds) };
        },
        sampleBusinessEntities: businessEntities,
        /** @param {import('../alumina/queries.js').BusinessQuery & {tasks: import('../alumina/queries.js').DatedTask[], nowMs: number}} input */
        sampleBusinessWorkspace: input => sampleBusinessWorkspace({ ...input, timeZone: config.businessTimeZone }, business),
        getBusinessEntity
    });
}
