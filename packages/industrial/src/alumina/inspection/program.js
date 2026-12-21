import { reject } from '../../errors.js';

export const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));
const heading = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);
export const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function buildProgram(item, route, points = route.points, returning = false, wait = 5, initialYaw, settings = { turnSeconds: 2, observationSeconds: { drone: 18, robot: 12 } }) {
    const parts = [];
    let time = 0;
    const firstHorizontal = points.find((point) => Math.hypot(point[0] - points[0][0], point[2] - points[0][2]) > 0.01);
    let yaw = initialYaw ?? (firstHorizontal ? heading(points[0], firstHorizontal) : 0);
    const append = (from, to, seconds, status, target, nextYaw = yaw) => {
        if (seconds <= 0) return;
        parts.push({ from, to, start: time, end: time + seconds, status, target, yaw, nextYaw, speed: distance(from, to) / seconds });
        time += seconds;
        yaw = nextYaw;
    };
    const baseTarget = { name: item.type === 'drone' ? '起降站' : '停靠站', position: item.home };
    append(points[0], points[0], wait, '待命', baseTarget);
    for (let index = 1; index < points.length; index++) {
        const from = points[index - 1];
        const to = points[index];
        const horizontal = Math.hypot(to[0] - from[0], to[2] - from[2]);
        const nextYaw = horizontal > 0.01 ? heading(from, to) : yaw;
        const target = !returning && route.observations[index] || { name: returning ? baseTarget.name : `路径点 ${index}`, position: to };
        if (Math.abs(angleDelta(yaw, nextYaw)) > 0.01) append(from, from, settings.turnSeconds, '调整朝向', target, yaw + angleDelta(yaw, nextYaw));
        const vertical = Math.abs(to[1] - from[1]) > 1 && horizontal < 0.01;
        let status = returning ? item.type === 'drone' ? '返航' : '返回站点' : item.type === 'drone' ? '巡飞中' : '沿道路巡视';
        if (vertical) status = to[1] > from[1] ? '起飞爬升' : '降落中';
        append(from, to, distance(from, to) / (vertical ? item.verticalSpeed : item.speed), status, target);
        if (!returning && route.observations[index]) append(to, to, settings.observationSeconds[item.type], item.type === 'drone' ? '悬停巡视' : '停靠巡视', target);
    }
    return { parts, total: time, end: points.at(-1), finalYaw: yaw, baseTarget, returning };
}

export function sampleProgram(program, elapsed) {
    const part = program.parts.find((item) => elapsed < item.end);
    if (!part) return { position: [...program.end], heading: program.finalYaw, speed: 0, status: '已完成', target: program.baseTarget, progress: 1, future: [], complete: true };
    const progress = Math.max(0, (elapsed - part.start) / (part.end - part.start));
    const position = part.from.map((value, index) => value + (part.to[index] - value) * progress);
    const future = [position];
    program.parts.slice(program.parts.indexOf(part)).forEach((step) => {
        if (distance(future.at(-1), step.to) > 0.01) future.push(step.to);
    });
    return {
        position,
        heading: part.yaw + (part.nextYaw - part.yaw) * progress * progress * (3 - 2 * progress),
        speed: part.speed,
        status: part.status,
        target: part.target,
        progress: Math.min(1, elapsed / program.total),
        future,
        complete: false,
        from: part.from,
        to: part.to
    };
}

export function returnPoints(item, route, state, returnHeight = 160) {
    if (item.type === 'drone') {
        const [x, , z] = state.position;
        return [state.position, [x, returnHeight, z], [item.home[0], returnHeight, item.home[2]], item.home].filter((point, index, points) => !index || distance(point, points[index - 1]) > 0.01);
    }
    // 将当前位置接入当前道路的两端，沿道路图求返回站点的最短路径。
    const graph = new Map();
    const key = (point) => point.join(',');
    const connect = (a, b) => {
        if (!graph.has(key(a))) graph.set(key(a), { point: a, edges: new Map() });
        if (!graph.has(key(b))) graph.set(key(b), { point: b, edges: new Map() });
        graph.get(key(a)).edges.set(key(b), distance(a, b));
        graph.get(key(b)).edges.set(key(a), distance(a, b));
    };
    for (let index = 1; index < route.points.length; index++) connect(route.points[index - 1], route.points[index]);
    connect(state.position, state.from || state.position);
    connect(state.position, state.to || state.position);
    const start = key(state.position);
    const goal = key(item.home);
    const costs = new Map([[start, 0]]);
    const previous = new Map();
    const pending = new Set(graph.keys());
    while (pending.size) {
        const current = [...pending].sort((a, b) => (costs.get(a) ?? Infinity) - (costs.get(b) ?? Infinity))[0];
        if (current === goal) break;
        pending.delete(current);
        graph.get(current).edges.forEach((cost, next) => {
            const candidate = costs.get(current) + cost;
            if (candidate < (costs.get(next) ?? Infinity)) {
                costs.set(next, candidate);
                previous.set(next, current);
            }
        });
    }
    if (!graph.has(goal) || !Number.isFinite(costs.get(goal))) reject('RETURN_ROUTE_UNREACHABLE', '当前巡视道路未连接停靠站，无法计算返航路径');
    const path = [goal];
    while (path[0] !== start) path.unshift(previous.get(path[0]));
    return path.map((id) => graph.get(id).point);
}
