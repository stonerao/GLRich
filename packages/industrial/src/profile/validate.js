import { reject } from '../errors.js';

const fail = message => reject('INVALID_PROFILE_CONFIG', message);
const requireValue = (condition, message) => { if (!condition) fail(message); };
const number = (value, label, minimum = -Infinity, exclusive = false) => requireValue(typeof value === 'number' && Number.isFinite(value) && (exclusive ? value > minimum : value >= minimum), `${label} 数值无效`);
const list = (value, label) => { requireValue(Array.isArray(value), `${label} 必须是数组`); return value; };
const record = (value, label) => { requireValue(value && typeof value === 'object' && !Array.isArray(value), `${label} 必须是对象`); return value; };
const point = (value, label) => { requireValue(Array.isArray(value) && value.length === 3 && value.every(item => typeof item === 'number' && Number.isFinite(item)), `${label} 必须是三维坐标`); };
const unique = (items, field, label) => { const map = new Map(); for (const item of items) { requireValue(typeof item[field] === 'string' && item[field].length > 0 && !map.has(item[field]), `${label} 身份缺失或重复: ${item[field]}`); map.set(item[field], item); } return map; };

function json(value, seen = new Set()) {
    requireValue(value === null || ['string', 'boolean', 'number', 'object'].includes(typeof value), '配置必须可序列化为 JSON');
    if (typeof value === 'number') number(value, '配置');
    if (value && typeof value === 'object') {
        requireValue((Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) && !seen.has(value), '配置不能含循环、Date 或运行时对象');
        seen.add(value);
        Object.values(value).forEach(item => json(item, seen));
        seen.delete(value);
    }
}

export function validateProfile(config) {
    json(config);
    requireValue(config.schemaVersion === 1 && config.profile === 'alumina', '不支持的工业配置版本或 profile');
    requireValue(config.enabled === true, '工业配置未启用');
    requireValue(typeof config.configVersion === 'string' && config.configVersion.length > 0, '缺少 configVersion');
    try { new Intl.DateTimeFormat('en', { timeZone: config.businessTimeZone }).format(0); } catch { fail('业务时区无效'); }
    requireValue(typeof config.businessTimeZone === 'string', '缺少业务时区');
    number(config.timeDomains?.operations?.durationSeconds, '运行时长', 0, true);
    number(config.timeDomains?.production?.durationSeconds, '生产时长', 0, true);
    requireValue(list(config.timeDomains.operations.rates, '运行倍速').length > 0 && config.timeDomains.operations.rates.every(rate => [1, 5, 20].includes(rate)), '运行倍速无效');
    requireValue(['normal', 'incident'].includes(config.defaults?.operationsScenario), '默认运行情景无效');
    requireValue(['normal', 'dissolve', 'rawmaterial', 'decompose', 'storage', 'missing', 'maintenance'].includes(config.defaults?.businessScenario), '默认工序情景无效');
    const objects = unique(list(config.objects, 'objects'), 'ref', '对象');
    const routes = unique(list(config.routes, 'routes'), 'ref', '路线');
    const processes = unique(list(config.processes, 'processes'), 'ref', '工序');
    const sources = unique(list(config.dataSources, 'dataSources'), 'ref', '数据源');
    requireValue(sources.size > 0, '工业配置缺少演示数据源');
    requireValue([...sources.values()].every(source => source.type === 'alumina-demo'), '当前纯采样器仅支持 alumina-demo 数据源，不能将实时数据源静默当作演示');
    for (const item of config.routes) {
        requireValue(['road', 'flight', 'patrol', 'flow'].includes(item.kind), `路线类型无效: ${item.ref}`);
        requireValue(list(item.points, item.ref).length >= 2, `路线至少需要两个点: ${item.ref}`);
        item.points.forEach(value => point(value, item.ref));
        requireValue(item.points.some(value => value.some((coordinate, index) => coordinate !== item.points[0][index])), `路线不能为零长度: ${item.ref}`);
        requireValue(!item.source || !['id', 'name', 'points'].some(key => key in item.source), `路线 source 不能覆盖顶层身份或路径: ${item.ref}`);
        if (item.source?.checkpointEntityRefs) requireValue(Array.isArray(item.source.checkpointEntityRefs) && item.source.checkpointEntityRefs.length === item.points.length && item.source.checkpointEntityRefs.every(ref => objects.has(ref)), `巡览检查点实体引用无效: ${item.ref}`);
    }
    const memberships = new Map();
    for (const process of config.processes) {
        list(process.entityRefs, process.ref).forEach(ref => { requireValue(objects.has(ref), `工序引用对象不存在: ${ref}`); requireValue(!memberships.has(ref), `对象不能归属多个工序: ${ref}`); memberships.set(ref, process.ref); });
        list(process.routeRefs, process.ref).forEach(ref => requireValue(routes.has(ref), `工序引用路线不存在: ${ref}`));
        for (const edge of process.source?.connections || []) requireValue(Array.isArray(edge) && edge.length === 2 && edge.every(ref => process.entityRefs.includes(ref)), `工序连线端点无效: ${process.ref}`);
        if (process.source?.features) {
            const features = unique(list(process.source.features, `${process.ref}.features`), 'id', '工序功能');
            for (const feature of features.values()) requireValue(typeof feature.name === 'string' && ['regions', 'flow', 'alarms', 'tasks', 'quality', 'comparison', 'inspection', 'inventory', 'camera'].includes(feature.effect), `工序功能效果无效: ${process.ref}/${feature.id}`);
            for (const [feature, rule] of Object.entries(process.source.featureFilters || {})) {
                requireValue(features.has(feature), `工序筛选引用功能不存在: ${process.ref}/${feature}`);
                for (const key of ['includeIds', 'excludeIds']) if (rule[key]) list(rule[key], `${feature}.${key}`).forEach(ref => requireValue(process.entityRefs.includes(ref), `工序筛选引用实体不存在: ${process.ref}/${ref}`));
            }
        }
    }
    const metric = (ref, id) => { const entity = objects.get(ref); requireValue(entity && Array.isArray(entity.source?.metrics) && entity.source.metrics.some(value => value.id === id), `指标引用不存在: ${ref}/${id}`); };
    for (const item of config.objects) {
        requireValue(['vehicle', 'person', 'device', 'inspection', 'process', 'camera', 'area'].includes(item.kind), `对象类型无效: ${item.ref}`);
        requireValue(typeof item.name === 'string' && item.name.length > 0, `对象缺少名称: ${item.ref}`);
        const source = record(item.source, `${item.ref}.source`);
        requireValue(!['id', 'name', 'position'].some(key => key in source), `对象 source 不能覆盖顶层身份或位置: ${item.ref}`);
        if (item.position !== undefined) point(item.position, item.ref);
        if (['vehicle', 'person', 'inspection'].includes(item.kind)) {
            const route = routes.get(source.routeId);
            requireValue(route, `对象引用路线不存在: ${item.ref}/${source.routeId}`);
            number(source.speed, `${item.ref}.speed`, 0, true);
            if (item.kind !== 'inspection') number(source.offset, `${item.ref}.offset`, 0);
            if (item.kind === 'vehicle') requireValue(source.type === 'vehicle' && route.kind === 'road', `车辆路线类型不匹配: ${item.ref}`);
            if (item.kind === 'person') requireValue(source.type === 'person' && route.kind === 'patrol', `人员路线类型不匹配: ${item.ref}`);
            if (item.kind === 'inspection') {
                requireValue(['drone', 'robot'].includes(source.type) && route.source?.type === source.type, `巡视路线类型不匹配: ${item.ref}`);
                point(source.home, `${item.ref}.home`);
                if (source.type === 'drone') number(source.verticalSpeed, `${item.ref}.verticalSpeed`, 0, true);
                requireValue(route.points.some(value => value.every((coordinate, index) => coordinate === source.home[index])), `巡视路线没有连接起降或停靠站: ${item.ref}`);
            }
        }
        if (['process', 'area', 'camera'].includes(item.kind)) requireValue(memberships.has(item.ref), `业务对象缺少工序归属: ${item.ref}`);
        if (source.processId && item.kind === 'process') requireValue(source.processId === memberships.get(item.ref), `工序归属冲突: ${item.ref}`);
        if (item.kind === 'area') requireValue(processes.has(source.targetProcess), `概览工序引用不存在: ${item.ref}`);
        if (['process', 'device'].includes(item.kind)) {
            unique(list(source.metrics, `${item.ref}.metrics`), 'id', '指标');
            source.metrics.forEach(value => { if (value.value !== null) number(value.value, `${item.ref}/${value.id}`); });
        }
        if (item.kind === 'device') { requireValue(source.type === 'device' && objects.get(source.entityId)?.kind === 'process', `设备业务实体不存在: ${item.ref}`); point(item.position, item.ref); }
        if (item.kind === 'camera') {
            point(item.position, item.ref);
            if (source.monitor || source.monitorPosition) {
                const monitor = record(source.monitor, `${item.ref}.monitor`);
                point(source.monitorPosition, `${item.ref}.monitorPosition`);
                requireValue(typeof source.cameraIndexCode === 'string' && source.cameraIndexCode.length > 0 && typeof source.area === 'string', '监控索引编号或区域无效');
                requireValue(typeof monitor.source === 'string' && monitor.source.length > 0 && typeof monitor.deviceCode === 'string' && monitor.deviceCode.length > 0, '监控来源和设备编号不能为空');
                requireValue(typeof monitor.planned === 'boolean' && ['badge', 'flat', 'pin'].includes(monitor.iconStyle) && ['normal', 'alarm', 'offline'].includes(monitor.status), '监控配置状态或图标无效');
                for (const key of ['heading', 'tilt', 'baseY']) number(monitor[key], `监控 ${key}`);
                number(monitor.mountHeight, '监控安装高度', 0);
                number(monitor.range, '监控范围', 0, true);
                number(monitor.fov, '监控视角', 0, true);
                requireValue(monitor.fov < 180 && Math.abs(monitor.tilt) <= 90, '监控视角或俯仰角越界');
                requireValue(typeof monitor.streamUrl === 'string' && (!monitor.streamUrl || /^https?:\/\//i.test(monitor.streamUrl)), '监控视频地址必须为 HTTP(S) 或空字符串');
                if (monitor.linkedEntityIds !== undefined) list(monitor.linkedEntityIds, '关联对象').forEach(ref => requireValue(objects.has(ref) || config.objects.some(object => object.source?.entityId === ref), `监控关联对象不存在: ${ref}`));
            }
        }
    }
    unique(config.objects.filter(item => item.kind === 'camera' && item.source.monitor).map(item => item.source.monitor), 'deviceCode', '监控设备编号');
    for (const route of config.routes.filter(item => item.source?.type === 'drone' || item.source?.type === 'robot')) {
        requireValue(route.kind === (route.source.type === 'drone' ? 'flight' : 'patrol'), `巡视路线种类不一致: ${route.ref}`);
        requireValue(config.objects.some(item => item.kind === 'inspection' && item.source.type === route.source.type), `路线缺少同类型巡视对象: ${route.ref}`);
        for (const [index, observation] of Object.entries(record(route.source.observations, `${route.ref}.observations`))) {
            requireValue(Number.isInteger(Number(index)) && Number(index) > 0 && Number(index) < route.points.length, `观察点索引越界: ${route.ref}/${index}`);
            requireValue(objects.get(observation.entityId)?.kind === 'process', `观察点实体不存在: ${observation.entityId}`);
            if (observation.position !== undefined) point(observation.position, '观察点位置');
        }
    }
    const rules = record(config.rules, 'rules');
    const operations = record(rules.operations, 'rules.operations');
    number(operations.loadedBeforeIndex, '装卸分界索引', 0);
    for (const [index, stop] of Object.entries(record(operations.vehicleStops, '车辆停站'))) { requireValue(Number.isInteger(Number(index)) && Number(index) >= 0 && Array.isArray(stop) && stop.length === 2 && typeof stop[1] === 'string', '车辆停站规则无效'); number(stop[0], '停站秒数', 0, true); }
    for (const vehicle of config.objects.filter(item => item.kind === 'vehicle')) for (const index of Object.keys(operations.vehicleStops)) requireValue(Number(index) < routes.get(vehicle.source.routeId).points.length, `车辆停站索引越界: ${vehicle.ref}/${index}`);
    record(operations.metricWave, '指标波动'); list(operations.metricWave.ids, '波动指标'); number(operations.metricWave.period, '波动周期', 0, true); number(operations.metricWave.amplitude, '波动幅度', 0);
    const threshold = rule => { number(rule.value, '规则模拟值'); requireValue(['gt', 'lt'].includes(rule.operator), '阈值比较方式无效'); if (rule.threshold !== null) number(rule.threshold, '阈值'); };
    list(operations.metricAlarms, '运行指标异常').forEach(rule => { requireValue(objects.get(rule.objectRef)?.kind === 'device', '指标异常对象必须为设备'); metric(rule.objectRef, rule.metricId); threshold(rule); requireValue(['normal', 'incident'].includes(rule.scenario), '运行异常情景无效'); });
    list(operations.stoppedVehicles, '车辆停车规则').forEach(rule => { requireValue(objects.get(rule.objectRef)?.kind === 'vehicle', '停车规则车辆不存在'); number(rule.at, '停车时间', 0); requireValue(['normal', 'incident'].includes(rule.scenario), '停车情景无效'); });
    list(operations.restrictedZones, '隔离区').forEach(zone => { ['minX', 'maxX', 'minZ', 'maxZ'].forEach(key => number(zone[key], key)); requireValue(zone.minX <= zone.maxX && zone.minZ <= zone.maxZ, '隔离区范围无效'); });
    const inspection = record(rules.inspection, 'rules.inspection');
    ['waitSeconds', 'turnSeconds', 'returnHeight', 'minimumBattery'].forEach(key => number(inspection[key], key, 0));
    ['drone', 'robot'].forEach(type => { number(inspection.observationSeconds?.[type], '观察停留', 0); number(inspection.batteryPerSecond?.[type], '电量消耗', 0); });
    const business = record(rules.business, 'rules.business');
    const daily = record(business.dailyMetrics, '每日指标');
    requireValue(/^\d{4}-\d{2}-\d{2}$/.test(daily.baselineDate) && Number.isFinite(Date.parse(daily.baselineDate)), '指标基准日期无效');
    requireValue(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(daily.time), '指标时间无效');
    number(daily.amplitude, '指标幅度', 0); number(daily.frequency, '指标频率', 0); number(daily.seedModulo, '指标种子模数', 0, true); list(daily.fixedIds, '固定指标');
    for (const scenario of ['normal', 'dissolve', 'rawmaterial', 'decompose', 'storage', 'missing', 'maintenance']) list(business.scenarios?.[scenario], `工序情景 ${scenario}`).forEach(rule => { requireValue(objects.get(rule.entityId)?.kind === 'process', `情景实体不存在: ${rule.entityId}`); if (rule.metricId) { metric(rule.entityId, rule.metricId); threshold(rule); } if (rule.quality === 'stale') number(rule.staleDays, '陈旧日期', 0); if (rule.position !== undefined && rule.position !== null) point(rule.position, '情景位置'); });
    metric(business.inspectionCount?.entityId, business.inspectionCount?.metricId);
    number(business.cameraMissingModulo, '摄像头缺失周期', 0, true); number(business.ledger?.incoming, '入库量', 0); number(business.ledger?.outgoing, '出库量', 0);
    requireValue(typeof business.qualityLabels?.normal === 'string' && typeof business.qualityLabels?.issue === 'string', '样本报告名称缺失');
    for (const records of Object.values(record(business.records, '业务记录模板'))) list(records, '业务记录模板').forEach(value => { for (const field of ['fromId', 'toId']) if (value[field]) requireValue(objects.get(value[field])?.kind === 'process', `业务记录对象不存在: ${value[field]}`); });
    for (const [ref, definitions] of Object.entries(record(business.summaries, '工序汇总'))) { requireValue(processes.has(ref), `汇总工序不存在: ${ref}`); list(definitions, ref).forEach(definition => { metric(definition.entityId, definition.metricId); if (definition.denominatorId) { metric(definition.entityId, definition.denominatorId); number(definition.factor, '汇总系数'); } }); }
    const production = record(rules.production, 'rules.production');
    const stages = list(production.productionStages, '生产章节'); requireValue(stages.length > 0, '生产章节不能为空'); unique(stages, 'id', '章节');
    const nodes = unique(list(production.processNodes, '生产节点'), 'id', '生产节点');
    const branches = unique(list(production.flowBranches, '生产分支'), 'id', '生产分支');
    number(production.introductionDuration, '总览时长', 0, true); number(production.chapterDuration, '章节时长', 0, true); number(production.branchStart, '分支进度', 0); requireValue(production.branchStart <= 1, '分支进度不能超过 1');
    requireValue(production.introductionDuration + stages.length * production.chapterDuration < config.timeDomains.production.durationSeconds, '生产时长不足以容纳章节和结束段');
    requireValue(list(production.stageMetrics, '章节指标').length === stages.length, '章节指标数量不匹配');
    stages.forEach((stage, index) => { list(stage.nodes, '章节节点').forEach(ref => requireValue(nodes.has(ref), `章节节点不存在: ${ref}`)); list(production.stageMetrics[index], '章节指标').forEach(id => metric(stage.entity, id)); });
    for (const [ref, definition] of Object.entries(record(production.branchMetrics, '分支指标'))) { requireValue(branches.has(ref), `分支不存在: ${ref}`); list(definition.ids, '分支指标').forEach(id => metric(definition.entity, id)); }
    for (const [index, ref] of Object.entries(record(production.branchByStage, '章节分支'))) requireValue(Number.isInteger(Number(index)) && stages[Number(index)] && branches.has(ref) && production.branchMetrics[ref], `章节分支引用无效: ${index}/${ref}`);
    for (const branch of branches.values()) list(branch.nodes, '分支节点').forEach(ref => requireValue(nodes.has(ref), `分支节点不存在: ${ref}`));
    const materials = record(production.flowMaterials, '物料'); record(production.flowColors, '流向颜色');
    const links = list(production.productionLinks, '生产连线');
    const linkIds = new Set(links.map(link => `${link.from}-${link.to}`)); requireValue(linkIds.size === links.length, '生产连线重复');
    links.forEach(link => { requireValue(nodes.has(link.from) && nodes.has(link.to), '生产连线端点不存在'); requireValue(Array.isArray(link.via) && link.via.every(value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)), '生产连线路径无效'); });
    for (const [ref, material] of Object.entries(record(production.linkMaterials, '连线物料'))) requireValue(linkIds.has(ref) && materials[material], `连线物料引用无效: ${ref}/${material}`);
    links.forEach(link => requireValue(production.linkMaterials[`${link.from}-${link.to}`], '生产连线缺少物料'));
    return { objects, routes, processes, memberships };
}

export function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
    return value;
}
