import { addBusinessDays, businessDayDifference, formatBusinessTimestamp } from '../calendar.js';
import { thresholdMatches } from './operations.js';

export function compileBusiness(entities, processEntities, cameraPoints, rules, timeZone) {
    function dailyMetric(metric, entityId, date) {
        const value = { ...metric, time: formatBusinessTimestamp(`${date}T${rules.dailyMetrics.time}`, timeZone), source: 'mock' };
        if (metric.value === null || rules.dailyMetrics.fixedIds.includes(metric.id)) return value;
        const seed =
            [...`${entityId}:${metric.id}`].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % rules.dailyMetrics.seedModulo;
        const day = businessDayDifference(date, rules.dailyMetrics.baselineDate);
        const factor = 1 + (Math.sin(seed + day * rules.dailyMetrics.frequency) - Math.sin(seed)) * rules.dailyMetrics.amplitude;
        value.value = Number((metric.value * factor).toFixed(metric.value < 1 ? 4 : 2));
        return value;
    }

    function getEntities(
        processId,
        scenario,
        date,
        saved = {},
        inspections = [],
        context
    ) {
        if (processId === 'yhloverview')
            return processEntities.map((region) => {
                const children = getEntities(region.targetProcess, scenario, date, saved, inspections, context);
                const source =
                    children.find(
                        (item) =>
                            item.issue &&
                            saved[`${scenario}:${item.id}:${date}`]?.signalState !== 'recovered'
                    ) ||
                    children.find((item) => item.state === 'unknown') ||
                    children[0];
                return {
                    ...structuredClone(region),
                    metrics: source.metrics,
                    sourceEntityId: source.id,
                    sourceName: source.name,
                    owner: source.owner,
                    issue: source.issue,
                    state: source.state
                };
            });
        const source = entities.filter((item) => item.processId === processId);
        return source.map((item) => {
            const entity = structuredClone(item);
            const id = entity.sourceEntityId || entity.id;
            entity.state = 'running';
            entity.issue = '';
            entity.metrics = entity.metrics.map((value) => dailyMetric(value, id, date));
            const activeDemo =
                date === context.today ||
                Object.keys(saved).some(
                    (key) => key.startsWith(`${scenario}:`) && key.endsWith(`:${date}`)
                );
            if (activeDemo) for (const rule of rules.scenarios[scenario]) {
                if (rule.entityId !== id) continue;
                if (rule.state !== undefined) entity.state = rule.state;
                if ('position' in rule) entity.position = rule.position;
                if (rule.metricId) entity.metrics.find(metric => metric.id === rule.metricId).value = rule.value;
                if (rule.issue && thresholdMatches(rule)) entity.issue = rule.issue;
                if (rule.quality === 'missing') entity.metrics.forEach(metric => { metric.value = null; metric.quality = 'missing'; });
                if (rule.quality === 'stale') entity.metrics = item.metrics.map(metric => ({ ...dailyMetric(metric, id, addBusinessDays(date, -rule.staleDays)), quality: 'stale' }));
            }
            if (saved[`${scenario}:${id}:${date}`]?.signalState === 'recovered') {
                const recoveredAt = saved[`${scenario}:${id}:${date}`].recoveredAt;
                entity.metrics = item.metrics.map((value) => ({
                    ...dailyMetric(value, id, date),
                    time: recoveredAt
                        ? formatBusinessTimestamp(recoveredAt, timeZone)
                        : formatBusinessTimestamp(`${date}T${rules.dailyMetrics.time}`, timeZone)
                }));
            }
            if (id === rules.inspectionCount.entityId) {
                const dailyInspections = inspections.filter((record) => record.time.startsWith(date));
                const checked = entity.metrics.find((value) => value.id === rules.inspectionCount.metricId);
                checked.value += new Set(dailyInspections.map((record) => record.entityId)).size;
                if (dailyInspections.length)
                    checked.time = formatBusinessTimestamp(dailyInspections[0].time, timeZone);
            }
            return entity;
        });
    }

    function getCameras(scenario) {
        return cameraPoints.map((point, index) => ({
            id: point.cameraIndexCode,
            cameraIndexCode: point.cameraIndexCode,
            name: point.name,
            area: point.area,
            kind: '模拟摄像头',
            processId: 'yhlcamera',
            owner: '监控值班组',
            position: [...point.position],
            size: [10, 10],
            state: scenario === 'missing' && index % rules.cameraMissingModulo === 0 ? 'unknown' : 'running',
            metrics: [],
            issue: ''
        }));
    }

    function getSummary(processId, scenario, date, saved, context) {
        return (rules.summaries[processId] || []).map(definition => {
            const target = entities.find(entity => entity.id === definition.entityId);
            const entity = getEntities(target.processId, scenario, date, saved, [], context).find(item => item.id === target.id);
            const metric = entity.metrics.find(item => item.id === definition.metricId);
            let value = metric.value;
            if (definition.denominatorId) {
                const denominator = entity.metrics.find(item => item.id === definition.denominatorId).value;
                value = value === null || !denominator ? null : Number(((value / denominator) * definition.factor).toFixed(1));
            }
            return { name: definition.name, value, unit: definition.unit, ...(definition.includeQuality ? { quality: metric.quality } : {}) };
        });
    }

    function getTrend(
        entity,
        metric,
        endDate,
        days = 7,
        scenario = 'normal',
        saved = {},
        inspections = [],
        context
    ) {
        return Array.from({ length: days }, (_, index) => {
            const time = addBusinessDays(endDate, -(days - index - 1));
            const daily = getEntities(
                entity.targetProcess || entity.processId,
                scenario,
                time,
                saved,
                inspections,
                context
            )
                .find((item) => item.id === (entity.sourceEntityId || entity.id))
                ?.metrics.find((item) => item.id === metric.id);
            return { time: time.slice(5), value: daily?.value ?? null };
        });
    }

    function getBusinessRecords(entity, feature, date) {
        const variables = { date, compactDate: date.replaceAll('-', ''), entityId: entity.id, qualityLabel: entity.issue ? rules.qualityLabels.issue : rules.qualityLabels.normal };
        return (rules.records[feature] || []).map(record => Object.fromEntries(Object.entries(record).map(([key, value]) => [key, typeof value === 'string' ? value.replace(/\{(date|compactDate|entityId|qualityLabel)\}/g, (_, name) => variables[name]) : value])));
    }

    function getLedger(entity, date) {
        const closing = entity.metrics.find((item) => item.id === 'stock')?.value;
        if (closing == null) return null;
        const incoming = rules.ledger.incoming;
        const outgoing = rules.ledger.outgoing;
        return {
            opening: closing - incoming + outgoing,
            incoming,
            outgoing,
            closing,
            records: [
                {
                    id: `IN-${date}-01`,
                    time: '08:20',
                    direction: '入库',
                    quantity: incoming,
                    batch: `${date.replaceAll('-', '')}-A`,
                    material: entity.material
                },
                {
                    id: `OUT-${date}-02`,
                    time: '10:15',
                    direction: '领用',
                    quantity: outgoing,
                    batch: `${date.replaceAll('-', '')}-A`,
                    material: entity.material
                }
            ]
        };
    }

    function getAlarm(entity, scenario, saved, date) {
        if (!entity.issue) return null;
        const id = `${scenario}:${entity.sourceEntityId || entity.id}:${date}`;
        return {
            id,
            entityId: entity.id,
            message: entity.issue,
            severity: 'warning',
            occurredAt: `${date} 08:10`,
            signalState: 'active',
            handlingState: 'pending',
            records: [],
            ...saved[id]
        };
    }

    return { getEntities, getCameras, getSummary, getTrend, getBusinessRecords, getLedger, getAlarm };
}
