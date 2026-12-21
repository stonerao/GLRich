export const thresholdMatches = (rule) => rule.threshold === null || (rule.operator === 'gt' ? rule.value > rule.threshold : rule.value < rule.threshold);

export function compileOperations({ vehicles, personnel, devices, routes }, rules, inspection) {
    const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));
    function timeline(points, speed, stops = {}) {
        const parts = [];
        let total = 0;
        points.forEach((point, index) => {
            if (stops[index]) {
                const [seconds, status] = stops[index];
                parts.push({ start: total, end: total + seconds, from: point, to: point, status, speed: 0, loaded: index < rules.loadedBeforeIndex });
                total += seconds;
            }
            if (index === points.length - 1) return;
            const seconds = distance(point, points[index + 1]) / speed;
            parts.push({ start: total, end: total + seconds, from: point, to: points[index + 1], status: index < rules.loadedBeforeIndex ? '运输中' : '返程', speed, loaded: index < rules.loadedBeforeIndex });
            total += seconds;
        });
        return { parts, total };
    }
    const movements = new Map([
        ...vehicles.map(item => [item.id, timeline(routes.find(route => route.id === item.routeId).points, item.speed, rules.vehicleStops)]),
        ...personnel.map(item => [item.id, timeline(item.points, item.speed)])
    ]);
    function sampleMovement(item, seconds) {
        const movement = movements.get(item.id);
        const elapsed = (item.offline ? 0 : seconds) + item.offset;
        const local = elapsed % movement.total;
        const part = movement.parts.find(value => local < value.end) || movement.parts.at(-1);
        const progress = (local - part.start) / (part.end - part.start);
        return {
            position: part.from.map((value, index) => value + (part.to[index] - value) * progress),
            heading: part.speed ? Math.atan2(part.to[0] - part.from[0], part.to[2] - part.from[2]) : 0,
            speed: part.speed, status: item.type === 'person' ? '巡检中' : part.status,
            loaded: part.loaded, trips: Math.floor(elapsed / movement.total), progress: local / movement.total
        };
    }
    function sampleObjects(seconds, scenario = 'normal', recovered = [], commands = []) {
        const objects = [...vehicles, ...personnel, ...devices].map(item => {
            const state = item.type !== 'device' ? sampleMovement(item, seconds) : { position: [...item.position], status: item.operation, speed: 0 };
            const route = item.type === 'vehicle' ? routes.find(value => value.id === item.routeId) : null;
            const recovery = recovered.find(event => event.id === item.id && event.at <= seconds);
            const metricAlarms = rules.metricAlarms.filter(rule => rule.objectRef === item.id && rule.scenario === scenario);
            const stopped = rules.stoppedVehicles.find(rule => rule.objectRef === item.id);
            let issue = metricAlarms.find(thresholdMatches)?.issue || '';
            if (item.type === 'person' && !item.restrictedAccess) {
                const [x, , z] = state.position;
                issue = rules.restrictedZones.find(zone => zone.scenario === scenario && x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ)?.issue || issue;
            }
            if (stopped?.scenario === scenario) {
                Object.assign(state, sampleMovement(item, stopped.at), { speed: 0, status: stopped.status });
                issue = stopped.issue;
            }
            if (recovery) issue = '';
            if (recovery && stopped) Object.assign(state, sampleMovement(item, stopped.at + seconds - recovery.at));
            const quality = item.offline ? 'stale' : 'good';
            const metrics = item.type === 'device' ? item.metrics.map(metric => {
                const metricAlarm = metricAlarms.find(rule => rule.metricId === metric.id);
                return {
                    ...metric,
                    value: item.offline ? null : metricAlarm?.metricId === metric.id && !recovery ? metricAlarm.value
                        : rules.metricWave.ids.includes(metric.id) ? Number((metric.value * (1 + Math.sin(seconds / rules.metricWave.period + item.id.length) * rules.metricWave.amplitude)).toFixed(2)) : metric.value,
                    quality
                };
            }) : [];
            return {
                ...item, ...state, issue, quality, metrics, route, recoveredAt: recovery?.at,
                status: item.offline ? item.type === 'device' ? '未知' : '离线' : state.status,
                health: item.offline ? '未知' : issue ? '异常' : '正常', lastSeen: item.offline ? 0 : seconds,
                color: item.offline ? '#8896a5' : issue ? '#ffb454' : item.color, area: item.area || route?.name || item.name
            };
        });
        return objects.concat(inspection.sampleInspectors(seconds, commands));
    }
    function historyPoints(item, seconds) {
        if (item.type === 'device') return [];
        const stopped = rules.stoppedVehicles.find(rule => rule.objectRef === item.id);
        if (stopped && item.issue) return [item.position];
        const end = item.offline ? 0 : seconds;
        const start = Math.max(0, end - 120);
        const points = [];
        const sample = time => sampleMovement(item, stopped && item.recoveredAt !== undefined ? stopped.at + Math.max(0, time - item.recoveredAt) : time).position;
        for (let time = start; time < end; time += 3) points.push(sample(time));
        points.push(sample(end));
        return points;
    }
    return { sampleObjects, sampleMovement, historyPoints };
}
