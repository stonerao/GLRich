import { buildProgram, sampleProgram, returnPoints } from '../alumina/inspection/program.js';

export function compileInspection(inspectors, inspectionRoutes, settings) {
    const initialPrograms = new Map(inspectors.map(item => { const route = inspectionRoutes.find(value => value.id === item.routeId); return [item.id, buildProgram(item, route, route.points, false, settings.waitSeconds, undefined, settings)]; }));

    function sampleInspector(item, seconds, commands = []) {
        let route = inspectionRoutes.find((value) => value.id === item.routeId);
        let missionItem = item;
        let program = initialPrograms.get(item.id);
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
                program = buildProgram(missionItem, route, returnPoints(missionItem, route, state, settings.returnHeight), true, 0, state.heading, settings);
                elapsed = 0;
                paused = false;
            }
            if (event.action === 'start' || event.action === 'route') {
                route = inspectionRoutes.find((value) => value.id === (event.routeId || route.id));
                // 源切线已从新路线起点启动；任务驻站同步到该点，避免返航仍寻找旧站造成断图。
                missionItem = { ...item, home: route.points[0] };
                program = buildProgram(missionItem, route, route.points, false, 0, state.heading, settings);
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
            ...missionItem, ...state,
            route,
            missionStart,
            paused,
            offline,
            issue: '',
            health: offline ? '未知' : '正常',
            quality: offline ? 'stale' : 'good',
            status: offline ? '离线' : paused ? '已暂停' : state.status,
            speed: offline || paused ? 0 : state.speed,
            battery: Math.max(settings.minimumBattery, Math.round(100 - activeTime * settings.batteryPerSecond[item.type])),
            height: Math.max(0, state.position[1] - item.home[1]),
            inspectionTarget: state.target,
            area: route.name,
            metrics: [],
            lastSeen: offline ? lastTime : seconds,
            returning: program.returning
        };
    }

    function sampleInspectors(seconds, commands = []) {
        return inspectors.map((item) => sampleInspector(item, seconds, commands));
    }

    function inspectionHistory(item, seconds, commands = [], range = 'recent') {
        const state = sampleInspector(item, seconds, commands);
        const start = Math.max(state.missionStart, range === 'mission' ? 0 : seconds - 120);
        const points = [];
        for (let time = start; time < seconds; time += 2) points.push(sampleInspector(item, time, commands).position);
        points.push(state.position);
        return points;
    }

    return { sampleInspector, sampleInspectors, inspectionHistory };
}
