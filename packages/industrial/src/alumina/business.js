import { entities, processEntities } from './entities.js';
import { plantCameraPoints } from './camera-points.js';
import { addBusinessDays, businessDayDifference, formatBusinessTimestamp } from '../calendar.js';

function dailyMetric(metric, entityId, date) {
    const value = { ...metric, time: `${date}T10:30:00+08:00`, source: 'mock' };
    if (
        metric.value === null ||
        [
            'plan',
            'consumption',
            'cycles',
            'trips',
            'planned',
            'checked',
            'gross',
            'tare',
            'net'
        ].includes(metric.id)
    )
        return value;
    const seed =
        [...`${entityId}:${metric.id}`].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 97;
    const day = businessDayDifference(date, '2000-01-01');
    const factor = 1 + (Math.sin(seed + day * 0.65) - Math.sin(seed)) * 0.012;
    value.value = Number((metric.value * factor).toFixed(metric.value < 1 ? 4 : 2));
    return value;
}

export function getEntities(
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
        if (activeDemo && scenario === 'dissolve' && id === 'dissolve-a') {
            entity.issue = '出口温度越过演示阈值';
            entity.metrics.find((value) => value.id === 'temperature').value = 90;
        }
        if (activeDemo && scenario === 'rawmaterial' && id === 'raw-desilicon') {
            entity.issue = '原料 A/S 低于演示目标';
            entity.metrics.find((value) => value.id === 'as').value = 5;
        }
        if (activeDemo && scenario === 'decompose' && id === 'decompose-a') {
            entity.issue = '槽组固含偏离演示范围';
            entity.metrics.find((value) => value.id === 'solids').value = 90;
        }
        if (activeDemo && scenario === 'storage' && id === 'storage-ore') {
            entity.issue = '库存不足 2 个消耗日';
            entity.metrics.find((value) => value.id === 'stock').value = 5;
        }
        if (activeDemo && scenario === 'missing' && id === 'raw-mill') {
            entity.state = 'unknown';
            entity.metrics.forEach((value) => {
                value.value = null;
                value.quality = 'missing';
            });
        }
        if (activeDemo && scenario === 'missing' && id === 'dissolve-b') {
            entity.state = 'unknown';
            entity.metrics = item.metrics.map((value) => ({
                ...dailyMetric(value, id, addBusinessDays(date, -1)),
                quality: 'stale'
            }));
        }
        if (activeDemo && scenario === 'missing' && id === 'storage-lime') entity.position = null;
        if (activeDemo && scenario === 'maintenance' && id === 'dissolve-pump')
            entity.state = 'maintenance';
        if (activeDemo && scenario === 'maintenance' && id === 'decompose-filter')
            entity.state = 'stopped';
        if (saved[`${scenario}:${id}:${date}`]?.signalState === 'recovered') {
            const recoveredAt = saved[`${scenario}:${id}:${date}`].recoveredAt;
            entity.metrics = item.metrics.map((value) => ({
                ...dailyMetric(value, id, date),
                time: recoveredAt
                    ? formatBusinessTimestamp(recoveredAt, context.timeZone)
                    : `${date}T10:30:00+08:00`
            }));
        }
        if (id === 'redmud-check') {
            const dailyInspections = inspections.filter((record) => record.time.startsWith(date));
            const checked = entity.metrics.find((value) => value.id === 'checked');
            checked.value += new Set(dailyInspections.map((record) => record.entityId)).size;
            if (dailyInspections.length)
                checked.time = formatBusinessTimestamp(dailyInspections[0].time, context.timeZone);
        }
        return entity;
    });
}

export function getCameras(scenario) {
    return plantCameraPoints.map((point, index) => ({
        id: point.cameraIndexCode,
        cameraIndexCode: point.cameraIndexCode,
        name: point.name,
        area: point.area,
        kind: '模拟摄像头',
        processId: 'yhlcamera',
        owner: '演示组',
        position: [point.position.x, 32, point.position.z],
        size: [10, 10],
        state: scenario === 'missing' && index % 7 === 0 ? 'unknown' : 'running',
        metrics: [],
        issue: ''
    }));
}

export function getSummary(processId, scenario, date, saved, context) {
    const list = getEntities(
        processId === 'yhloverview' ? 'decompose' : processId,
        scenario,
        date,
        saved,
        [],
        context
    );
    const value = (id, metricId) =>
        list.find((item) => item.id === id)?.metrics.find((item) => item.id === metricId)?.value ??
        null;
    const completion = (actual, plan) =>
        actual === null || !plan ? null : Number(((actual / plan) * 100).toFixed(1));
    if (processId === 'yhloverview')
        return [
            { name: '焙烧当日产量', value: value('decompose-bake', 'output'), unit: 't' },
            {
                name: '焙烧计划完成率',
                value: completion(
                    value('decompose-bake', 'output'),
                    value('decompose-bake', 'plan')
                ),
                unit: '%'
            }
        ];
    if (processId === 'rawmaterial')
        return [
            { name: '当日处理量', value: value('raw-mill', 'output'), unit: 't' },
            {
                name: '计划完成率',
                value: completion(value('raw-mill', 'output'), value('raw-mill', 'plan')),
                unit: '%'
            }
        ];
    if (processId === 'dissolve')
        return [
            { name: 'A组净溶出率', value: value('dissolve-a', 'yield'), unit: '%' },
            {
                name: 'B组净溶出率',
                value: value('dissolve-b', 'yield'),
                unit: '%',
                quality: list
                    .find((item) => item.id === 'dissolve-b')
                    ?.metrics.find((item) => item.id === 'yield')?.quality
            }
        ];
    if (processId === 'decompose')
        return [
            { name: 'Ⅰ组分解率', value: value('decompose-a', 'yield'), unit: '%' },
            { name: 'Ⅱ组分解率', value: value('decompose-b', 'yield'), unit: '%' }
        ];
    if (processId === 'redmud')
        return [
            { name: '当日接收量', value: value('redmud-store', 'received'), unit: 't' },
            { name: '当日转运量', value: value('redmud-store', 'transferred'), unit: 't' }
        ];
    if (processId === 'storage') {
        const oreStock = value('storage-ore', 'stock');
        const consumption = value('storage-ore', 'consumption');
        return [
            { name: '铝土矿库存', value: oreStock, unit: 't' },
            {
                name: '铝土矿可用天数',
                value:
                    oreStock === null || !consumption
                        ? null
                        : Number((oreStock / consumption).toFixed(1)),
                unit: '天'
            }
        ];
    }
    return [];
}

export function getTrend(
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

export function getBusinessRecords(entity, feature, date) {
    if (feature === 'weighing')
        return [
            {
                id: `WEIGH-${date}-01`,
                time: '10:15',
                label: '示例计量 A',
                quantity: 20,
                gross: 30,
                tare: 10,
                fromId: 'storage-weigh',
                toId: 'storage-ore',
                batch: `${date.replaceAll('-', '')}-A`
            },
            {
                id: `WEIGH-${date}-02`,
                time: '09:40',
                label: '示例计量 B',
                quantity: 20,
                gross: 30,
                tare: 10,
                fromId: 'storage-weigh',
                toId: 'storage-coal',
                batch: `${date.replaceAll('-', '')}-B`
            }
        ];
    if (feature === 'transfer')
        return [
            {
                id: `MOVE-${date}-01`,
                time: '10:20',
                label: '示例转运',
                quantity: 10,
                fromId: 'redmud-transfer',
                toId: 'redmud-store',
                batch: `${date.replaceAll('-', '')}-RM`
            },
            {
                id: `MOVE-${date}-02`,
                time: '09:15',
                label: '示例转运',
                quantity: 10,
                fromId: 'redmud-transfer',
                toId: 'redmud-store',
                batch: `${date.replaceAll('-', '')}-RM`
            }
        ];
    if (feature === 'quality')
        return [
            {
                id: `SAMPLE-${date}-${entity.id}`,
                time: '08:00 采样 / 10:30 报告',
                label: entity.issue ? '演示样本异常' : '演示样本报告',
                batch: `${date.replaceAll('-', '')}-Q`,
                entityId: entity.id
            }
        ];
    return [];
}

export function getLedger(entity, date) {
    const closing = entity.metrics.find((item) => item.id === 'stock')?.value;
    if (closing == null) return null;
    const incoming = 20;
    const outgoing = 10;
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

export function getAlarm(entity, scenario, saved, date) {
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
