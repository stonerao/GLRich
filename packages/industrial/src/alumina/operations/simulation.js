import { routes, vehicles, personnel, devices, restrictedZone } from './catalog.js';
import { sampleInspectors } from '../inspection/simulation.js';

export const duration = 900;

const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));

function timeline(points, speed, stops = {}) {
    const parts = [];
    let total = 0;
    points.forEach((point, index) => {
        if (stops[index]) {
            const [seconds, status] = stops[index];
            parts.push({ start: total, end: total + seconds, from: point, to: point, status, speed: 0, loaded: index < 2 });
            total += seconds;
        }
        if (index === points.length - 1) return;
        const seconds = distance(point, points[index + 1]) / speed;
        parts.push({ start: total, end: total + seconds, from: point, to: points[index + 1], status: index < 2 ? '运输中' : '返程', speed, loaded: index < 2 });
        total += seconds;
    });
    return { parts, total };
}

const movements = new Map([
    ...vehicles.map((item) => [item.id, timeline(routes.find((route) => route.id === item.routeId).points, item.speed, { 0: [20, '待发车'], 2: [40, '装卸作业'], 4: [12, '任务完成'] })]),
    ...personnel.map((item) => [item.id, timeline(item.points, item.speed)])
]);

export function sampleMovement(item, seconds) {
    const movement = movements.get(item.id);
    const elapsed = (item.offline ? 0 : seconds) + item.offset;
    const local = elapsed % movement.total;
    const part = movement.parts.find((value) => local < value.end) || movement.parts.at(-1);
    const progress = (local - part.start) / (part.end - part.start);
    return {
        position: part.from.map((value, index) => value + (part.to[index] - value) * progress),
        heading: part.speed ? Math.atan2(part.to[0] - part.from[0], part.to[2] - part.from[2]) : 0,
        speed: part.speed,
        status: item.type === 'person' ? '巡检中' : part.status,
        loaded: part.loaded,
        trips: Math.floor(elapsed / movement.total),
        progress: local / movement.total
    };
}

export function sampleObjects(seconds, scenario = 'normal', recovered = [], commands = []) {
    const objects = [...vehicles, ...personnel, ...devices].map((item) => {
        const moving = item.type !== 'device';
        const state = moving ? sampleMovement(item, seconds) : { position: [...item.position], status: item.operation, speed: 0 };
        const route = item.type === 'vehicle' ? routes.find((value) => value.id === item.routeId) : null;
        const recovery = recovered.find((event) => event.id === item.id && event.at <= seconds);
        let issue = '';
        if (item.type === 'device' && item.entityId === 'dissolve-pump' && scenario === 'incident') issue = '代表测点振动偏高';
        if (item.type === 'person' && !item.restrictedAccess && scenario === 'incident') {
            const [x, , z] = state.position;
            if (x >= restrictedZone.minX && x <= restrictedZone.maxX && z >= restrictedZone.minZ && z <= restrictedZone.maxZ) issue = '进入转运隔离区';
        }
        if (item.type === 'vehicle' && item.id === 'vehicle-3' && scenario === 'incident') {
            const stopped = sampleMovement(item, 75);
            Object.assign(state, stopped, { speed: 0, status: '异常停车' });
            issue = '运输途中异常停车';
        }
        if (recovery) issue = '';
        if (recovery && item.id === 'vehicle-3') Object.assign(state, sampleMovement(item, 75 + seconds - recovery.at));
        const quality = item.offline ? 'stale' : 'good';
        const metrics = item.type === 'device' ? item.metrics.map((metric) => ({
            ...metric,
            value: item.offline ? null : item.entityId === 'dissolve-pump' && metric.id === 'vibration' && issue ? 90
                : ['temperature', 'pressure', 'current', 'vibration', 'load', 'feed', 'rate'].includes(metric.id)
                    ? Number((metric.value * (1 + Math.sin(seconds / 17 + item.id.length) * 0.008)).toFixed(2)) : metric.value,
            quality
        })) : [];
        return {
            ...item, ...state, issue, quality, metrics, route,
            recoveredAt: recovery?.at,
            status: item.offline ? item.type === 'device' ? '未知' : '离线' : state.status,
            health: item.offline ? '未知' : issue ? '异常' : '正常',
            lastSeen: item.offline ? 0 : seconds,
            color: item.offline ? '#8896a5' : issue ? '#ffb454' : item.color,
            area: item.area || route?.name || item.name
        };
    });
    return objects.concat(sampleInspectors(seconds, commands));
}

export function historyPoints(item, seconds) {
    if (item.type === 'device') return [];
    if (item.id === 'vehicle-3' && item.issue) return [item.position];
    const end = item.offline ? 0 : seconds;
    const start = Math.max(0, end - 120);
    const points = [];
    const sample = (time) => sampleMovement(item, item.id === 'vehicle-3' && item.recoveredAt !== undefined ? 75 + Math.max(0, time - item.recoveredAt) : time).position;
    for (let time = start; time < end; time += 3) points.push(sample(time));
    points.push(sample(end));
    return points;
}
