import { entities, processEntities, connections, inspectionRoute } from '../alumina/entities.js';
import { routes, vehicles, personnel, devices, restrictedZone } from '../alumina/operations/catalog.js';
import { inspectionRoutes, inspectors } from '../alumina/inspection/catalog.js';
import { processNodes, productionStages, flowBranches, productionLinks, flowColors } from '../alumina/production/catalog.js';
import { flowMaterials, linkMaterials } from '../alumina/production/materials.js';
import { plantCameraPoints } from '../alumina/camera-points.js';
import { processes as businessWorkspaces } from '../alumina/workspaces.js';
import { aluminaDashboardConfig } from '../alumina/dashboard-config.js';
import type { BusinessScenario, OperationsScenario, PlaybackRate } from '../types.js';

export interface IndustrialRuntimeConfig {
    schemaVersion: 1;
    enabled: boolean;
    profile?: string;
    configVersion?: string;
    businessTimeZone: string;
    timeDomains: { operations: { durationSeconds: number; rates: PlaybackRate[] }; production: { durationSeconds: number } };
    defaults: { operationsScenario: OperationsScenario; businessScenario: BusinessScenario };
    objects: Array<{ ref: string; kind: 'vehicle' | 'person' | 'device' | 'inspection' | 'process' | 'camera' | 'area'; name: string; position?: number[]; source?: Record<string, unknown> }>;
    routes: Array<{ ref: string; kind: 'road' | 'flight' | 'patrol' | 'flow'; name: string; points: number[][]; closed?: boolean; source?: Record<string, unknown> }>;
    processes: Array<{ ref: string; name: string; entityRefs: string[]; routeRefs: string[]; source?: Record<string, unknown> }>;
    rules: Record<string, unknown>;
    dataSources: Array<{ ref: string; type: 'alumina-demo' | 'query' | 'realtime'; accessCode?: string; params?: Record<string, unknown> }>;
}

function object(item: Record<string, unknown> & { id: string; name?: string }, kind: IndustrialRuntimeConfig['objects'][number]['kind']) {
    const { id, name, position, ...source } = item;
    return { ref: id, name: name!, kind, ...(position ? { position: position as number[] } : {}), source };
}

function route(item: Record<string, unknown> & { id: string; name: string; points: number[][] }, kind: IndustrialRuntimeConfig['routes'][number]['kind']) {
    const { id, name, points, ...source } = item;
    return { ref: id, name, kind, points, source };
}

const featureFilters: Record<string, Record<string, { includeIds?: string[]; excludeIds?: string[]; kind?: string }>> = {
    decompose: { filter: { includeIds: ['decompose-filter'] }, quality: { includeIds: ['decompose-bake'] }, efficiency: { includeIds: ['decompose-a', 'decompose-b'] } },
    rawmaterial: { quality: { includeIds: ['raw-desilicon'] } },
    redmud: { quality: { includeIds: ['redmud-store'] } },
    dissolve: { heating: { excludeIds: ['dissolve-pump'] } },
    storage: { inventory: { kind: '堆区' }, quality: { kind: '堆区' } }
};

export function createAluminaBusinessRuntime(options: { configVersion?: string } = {}): IndustrialRuntimeConfig {
    const config: IndustrialRuntimeConfig = {
        schemaVersion: 1, enabled: true, profile: 'alumina', configVersion: options.configVersion ?? 'demo-v1',
        businessTimeZone: 'Asia/Shanghai',
        timeDomains: { operations: { durationSeconds: 900, rates: [1, 5, 20] }, production: { durationSeconds: 120 } },
        defaults: { operationsScenario: 'normal', businessScenario: 'normal' },
        objects: [
            ...vehicles.map(item => object(item, 'vehicle')),
            ...personnel.map(item => { const { points, ...source } = item; return object({ ...source, routeId: `person-route-${item.id}` }, 'person'); }),
            ...devices.map(item => object(item, 'device')),
            ...inspectors.map(item => object(item, 'inspection')),
            ...entities.map(item => object(item, 'process')),
            ...processEntities.map(item => object(item, 'area')),
            ...plantCameraPoints.map(item => object({
                ...item, id: item.cameraIndexCode, position: [item.position.x, 32, item.position.z],
                monitorPosition: [item.position.x, 4, item.position.z],
                monitor: { source: 'demo', deviceCode: item.cameraIndexCode, iconStyle: 'badge', status: 'normal', heading: 0, tilt: 20, fov: 60, range: 35, mountHeight: 4, baseY: 0, streamUrl: '', planned: false }
            }, 'camera'))
        ],
        routes: [
            ...routes.map(item => route(item, 'road')),
            ...personnel.map(item => route({ id: `person-route-${item.id}`, name: item.area, points: item.points }, 'patrol')),
            ...inspectionRoutes.map(item => route({ ...item, observations: Object.fromEntries(Object.entries(item.observations).map(([index, target]) => [index, { entityId: target.entityId }])) }, item.type === 'drone' ? 'flight' : 'patrol')),
            route({ id: 'business-inspection', name: '赤泥工序巡视', points: inspectionRoute, checkpointEntityRefs: inspectionRoute.map((_, index) => index < 2 ? 'redmud-transfer' : 'redmud-check') }, 'patrol')
        ],
        processes: [
            ...processEntities.map(item => ({ ref: item.targetProcess, name: item.name, entityRefs: entities.filter(entity => entity.processId === item.targetProcess).map(entity => entity.id), routeRefs: item.targetProcess === 'redmud' ? ['business-inspection'] : [], source: { connections: connections[item.targetProcess as keyof typeof connections] } })),
            { ref: 'yhloverview', name: '氧化铝总览', entityRefs: processEntities.map(item => item.id), routeRefs: [], source: { connections: connections.yhloverview } },
            { ref: 'yhlcamera', name: '全厂监控', entityRefs: plantCameraPoints.map(item => item.cameraIndexCode), routeRefs: [] }
        ],
        rules: {
            dashboard: aluminaDashboardConfig,
            operations: {
                vehicleStops: { 0: [20, '待发车'], 2: [40, '装卸作业'], 4: [12, '任务完成'] }, loadedBeforeIndex: 2,
                metricWave: { ids: ['temperature', 'pressure', 'current', 'vibration', 'load', 'feed', 'rate'], amplitude: 0.008, period: 17 },
                metricAlarms: [{ objectRef: 'device-dissolve-pump', metricId: 'vibration', scenario: 'incident', value: 90, threshold: null, operator: 'gt', issue: '代表测点振动偏高' }],
                stoppedVehicles: [{ objectRef: 'vehicle-3', scenario: 'incident', at: 75, issue: '运输途中异常停车', status: '异常停车' }],
                restrictedZones: [{ ...restrictedZone, scenario: 'incident', issue: '进入转运隔离区' }]
            },
            inspection: { waitSeconds: 5, turnSeconds: 2, observationSeconds: { drone: 18, robot: 12 }, returnHeight: 160, minimumBattery: 20, batteryPerSecond: { drone: 0.1, robot: 0.035 } },
            business: {
                spatial: { schemaVersion: 1, labelMetrics: { features: { comparison: 'yield', efficiency: 'yield', inventory: 'stock', weighing: 'net', transfer: 'transferred', inspection: 'checked', heating: 'load' }, qualityByProcess: { rawmaterial: 'alumina', dissolve: 'yield', decompose: 'sio2', redmud: 'moisture', storage: 'alumina' }, qualityByEntity: { 'storage-coal': 'heat', 'storage-lime': 'cao' } } },
                dailyMetrics: { baselineDate: '2000-01-01', amplitude: 0.012, frequency: 0.65, seedModulo: 97, time: '10:30:00', fixedIds: ['plan', 'consumption', 'cycles', 'trips', 'planned', 'checked', 'gross', 'tare', 'net'] },
                scenarios: {
                    normal: [],
                    dissolve: [{ entityId: 'dissolve-a', issue: '出口温度越过演示阈值', metricId: 'temperature', value: 90, threshold: null, operator: 'gt' }],
                    rawmaterial: [{ entityId: 'raw-desilicon', issue: '原料 A/S 低于演示目标', metricId: 'as', value: 5, threshold: null, operator: 'lt' }],
                    decompose: [{ entityId: 'decompose-a', issue: '槽组固含偏离演示范围', metricId: 'solids', value: 90, threshold: null, operator: 'gt' }],
                    storage: [{ entityId: 'storage-ore', issue: '库存不足 2 个消耗日', metricId: 'stock', value: 5, threshold: null, operator: 'lt' }],
                    missing: [{ entityId: 'raw-mill', state: 'unknown', quality: 'missing' }, { entityId: 'dissolve-b', state: 'unknown', quality: 'stale', staleDays: 1 }, { entityId: 'storage-lime', position: null }],
                    maintenance: [{ entityId: 'dissolve-pump', state: 'maintenance' }, { entityId: 'decompose-filter', state: 'stopped' }]
                },
                inspectionCount: { entityId: 'redmud-check', metricId: 'checked' },
                cameraMissingModulo: 7,
                ledger: { incoming: 20, outgoing: 10 },
                qualityLabels: { normal: '演示样本报告', issue: '演示样本异常' },
                records: {
                    weighing: [
                        { id: 'WEIGH-{date}-01', time: '10:15', label: '示例计量 A', quantity: 20, gross: 30, tare: 10, fromId: 'storage-weigh', toId: 'storage-ore', batch: '{compactDate}-A' },
                        { id: 'WEIGH-{date}-02', time: '09:40', label: '示例计量 B', quantity: 20, gross: 30, tare: 10, fromId: 'storage-weigh', toId: 'storage-coal', batch: '{compactDate}-B' }
                    ],
                    transfer: [
                        { id: 'MOVE-{date}-01', time: '10:20', label: '示例转运', quantity: 10, fromId: 'redmud-transfer', toId: 'redmud-store', batch: '{compactDate}-RM' },
                        { id: 'MOVE-{date}-02', time: '09:15', label: '示例转运', quantity: 10, fromId: 'redmud-transfer', toId: 'redmud-store', batch: '{compactDate}-RM' }
                    ],
                    quality: [{ id: 'SAMPLE-{date}-{entityId}', time: '08:00 采样 / 10:30 报告', label: '{qualityLabel}', batch: '{compactDate}-Q', entityId: '{entityId}' }]
                },
                summaries: {
                    yhloverview: [{ name: '焙烧当日产量', entityId: 'decompose-bake', metricId: 'output', unit: 't' }, { name: '焙烧计划完成率', entityId: 'decompose-bake', metricId: 'output', denominatorId: 'plan', factor: 100, unit: '%' }],
                    rawmaterial: [{ name: '当日处理量', entityId: 'raw-mill', metricId: 'output', unit: 't' }, { name: '计划完成率', entityId: 'raw-mill', metricId: 'output', denominatorId: 'plan', factor: 100, unit: '%' }],
                    dissolve: [{ name: 'A组净溶出率', entityId: 'dissolve-a', metricId: 'yield', unit: '%' }, { name: 'B组净溶出率', entityId: 'dissolve-b', metricId: 'yield', unit: '%', includeQuality: true }],
                    decompose: [{ name: 'Ⅰ组分解率', entityId: 'decompose-a', metricId: 'yield', unit: '%' }, { name: 'Ⅱ组分解率', entityId: 'decompose-b', metricId: 'yield', unit: '%' }],
                    redmud: [{ name: '当日接收量', entityId: 'redmud-store', metricId: 'received', unit: 't' }, { name: '当日转运量', entityId: 'redmud-store', metricId: 'transferred', unit: 't' }],
                    storage: [{ name: '铝土矿库存', entityId: 'storage-ore', metricId: 'stock', unit: 't' }, { name: '铝土矿可用天数', entityId: 'storage-ore', metricId: 'stock', denominatorId: 'consumption', factor: 1, unit: '天' }]
                }
            },
            production: {
                introductionDuration: 5, chapterDuration: 12, branchStart: 0.6,
                stageMetrics: [['stock', 'consumption', 'alumina', 'as'], ['rate', 'output', 'power', 'plan'], ['alumina', 'as', 'sulfur', 'carbon'], ['temperature', 'pressure', 'feed', 'yield'], ['feed', 'yield', 'temperature', 'pressure'], ['solids', 'yield', 'temperature'], ['load', 'efficiency', 'cycles'], ['output', 'plan', 'ignition', 'na2o'], ['output', 'plan', 'sio2', 'na2o']],
                branchMetrics: { mother: { entity: 'decompose-filter', ids: ['load', 'efficiency', 'cycles'] }, seed: { entity: 'decompose-filter', ids: ['efficiency', 'load', 'cycles'] }, redmud: { entity: 'redmud-store', ids: ['received', 'moisture', 'alkali', 'transferred'] } },
                branchByStage: { 4: 'redmud', 5: 'seed', 6: 'mother' },
                processNodes, productionStages, flowBranches, productionLinks, flowColors, flowMaterials, linkMaterials
            }
        },
        dataSources: [{ ref: 'alumina-demo', type: 'alumina-demo', params: { source: 'alumina-demo', sceneModelRef: '' } }]
    };
    for (const process of config.processes) {
        const workspace = businessWorkspaces[process.ref as keyof typeof businessWorkspaces];
        process.source = { ...process.source, shortName: workspace.shortName, features: workspace.features.map(([id, name, effect]) => ({ id, name, effect })), featureFilters: featureFilters[process.ref] || {} };
    }
    return JSON.parse(JSON.stringify(config)) as IndustrialRuntimeConfig;
}
