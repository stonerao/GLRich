import { inspectors, inspectionRoutes } from './catalog.js';
import { buildProgram, sampleProgram, returnPoints } from './program.js';

const initialPrograms = new Map(inspectionRoutes.map((route) => [route.id, buildProgram(inspectors.find((item) => item.routeId === route.id) || inspectors.find((item) => item.type === route.type), route)]));

export function sampleInspector(item, seconds, commands = []) {
    let route = inspectionRoutes.find((value) => value.id === item.routeId);
    let program = initialPrograms.get(route.id);
    let elapsed = 0;
    let activeTime = 0;
    let lastTime = 0;
    let paused = false;
    let offline = false;
    let missionStart = 0;
    commands.filter((event) => event.id === item.id && event.at <= seconds).forEach((event) => {
        if (!paused && !offline) {
            const delta = event.at - lastTime;
            activeTime += Math.min(delta, Math.max(0, program.total - elapsed));
            elapsed += delta;
        }
        const state = sampleProgram(program, elapsed);
        if (event.action === 'pause') paused = true;
        if (event.action === 'resume') paused = false;
        if (event.action === 'offline') offline = true;
        if (event.action === 'online') offline = false;
        if (event.action === 'return') {
            program = buildProgram(item, route, returnPoints(item, route, state), true, 0, state.heading);
            elapsed = 0;
            paused = false;
        }
        if (event.action === 'start' || event.action === 'route') {
            route = inspectionRoutes.find((value) => value.id === (event.routeId || route.id));
            program = buildProgram(item, route, route.points, false, 0, state.heading);
            elapsed = 0;
            paused = false;
            missionStart = event.at;
        }
        lastTime = event.at;
    });
    if (!paused && !offline) {
        const delta = seconds - lastTime;
        activeTime += Math.min(delta, Math.max(0, program.total - elapsed));
        elapsed += delta;
    }
    const state = sampleProgram(program, elapsed);
    return {
        ...item, ...state,
        route,
        missionStart,
        paused,
        offline,
        issue: '',
        health: offline ? '未知' : '正常',
        quality: offline ? 'stale' : 'good',
        status: offline ? '离线' : paused ? '已暂停' : state.status,
        speed: offline || paused ? 0 : state.speed,
        battery: Math.max(20, Math.round(100 - activeTime * (item.type === 'drone' ? 0.1 : 0.035))),
        height: Math.max(0, state.position[1] - item.home[1]),
        inspectionTarget: state.target,
        area: route.name,
        metrics: [],
        lastSeen: offline ? lastTime : seconds,
        returning: program.returning
    };
}

export function sampleInspectors(seconds, commands = []) {
    return inspectors.map((item) => sampleInspector(item, seconds, commands));
}

export function inspectionHistory(item, seconds, commands = [], range = 'recent') {
    const state = sampleInspector(item, seconds, commands);
    const start = Math.max(state.missionStart, range === 'mission' ? 0 : seconds - 120);
    const points = [];
    for (let time = start; time < seconds; time += 2) points.push(sampleInspector(item, time, commands).position);
    points.push(state.position);
    return points;
}
