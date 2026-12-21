import { anchorClock, createClock, OPERATIONS_DURATION, PRODUCTION_DURATION, sampleClock, seekClock, setClockPlaying, setClockRate } from './clock.js';
import { reject } from './errors.js';
import type { IndustrialProfile, IndustrialSessionInput, IndustrialSessionState, SessionCommand } from './types.js';

export const INDUSTRIAL_POLICY_VERSION = '1';
export const OPERATIONS_SCENARIOS = ['normal', 'incident'] as const;
export const BUSINESS_SCENARIOS = ['normal', 'dissolve', 'rawmaterial', 'decompose', 'storage', 'missing', 'maintenance'] as const;

export function createIndustrialSession(input: IndustrialSessionInput, nowMs: number): IndustrialSessionState {
    return {
        sessionId: input.sessionId,
        businessProjectId: input.businessProjectId,
        configVersion: input.configVersion,
        policyVersion: input.policyVersion ?? INDUSTRIAL_POLICY_VERSION,
        operationsScenario: input.operationsScenario ?? 'incident',
        businessScenario: input.businessScenario ?? 'dissolve',
        businessDate: input.businessDate,
        generation: 0,
        operations: createClock(input.operationsDuration ?? OPERATIONS_DURATION, nowMs, input.playing ?? true),
        production: createClock(input.productionDuration ?? PRODUCTION_DURATION, nowMs, false),
        mode: 'operations',
        operationsResume: null,
        recovery: { normal: [], incident: [] },
        inspectionCommands: []
    };
}

export function sampleSession(state: IndustrialSessionState, nowMs: number, profile: IndustrialProfile) {
    const seconds = sampleClock(state.operations, nowMs);
    const recovery = state.recovery[state.operationsScenario].filter(event => event.generation === state.generation);
    const commands = state.inspectionCommands.filter(event => event.generation === state.generation);
    return {
        mode: state.mode,
        operations: { ...anchorClock(state.operations, nowMs), seconds },
        production: { ...anchorClock(state.production, nowMs), seconds: sampleClock(state.production, nowMs) },
        operationsScenario: state.operationsScenario,
        businessScenario: state.businessScenario,
        businessDate: state.businessDate,
        generation: state.generation,
        objects: profile.sampleObjects(seconds, state.operationsScenario, recovery, commands)
    };
}

export function applySessionCommand(
    state: IndustrialSessionState,
    command: SessionCommand,
    nowMs: number,
    profile?: IndustrialProfile
): IndustrialSessionState {
    const next: IndustrialSessionState = {
        ...state,
        operations: anchorClock(state.operations, nowMs),
        production: anchorClock(state.production, nowMs)
    };
    if ((command.type.startsWith('operations.') || command.type === 'inspection.command') && state.mode === 'production') {
        reject('OPERATIONS_SUSPENDED', '请先退出生产讲解，再操作运行演示');
    }
    switch (command.type) {
    case 'operations.play':
        next.operations = setClockPlaying(state.operations, true, nowMs);
        break;
    case 'operations.pause':
        next.operations.playing = false;
        break;
    case 'operations.rate':
        if (profile?.operationsRates && !profile.operationsRates.includes(command.rate)) reject('INVALID_PLAYBACK_RATE', '当前业务配置不支持该倍速');
        next.operations = setClockRate(state.operations, command.rate, nowMs);
        break;
    case 'operations.seek':
        next.operations = seekClock(state.operations, command.seconds, nowMs);
        break;
    case 'operations.restart':
        next.operations = { ...createClock(state.operations.durationSeconds, nowMs), rate: state.operations.rate };
        next.generation++;
        next.recovery = { normal: [], incident: [] };
        next.inspectionCommands = [];
        break;
    case 'operations.scenario':
        assertOperationsWritable(state);
        if (!OPERATIONS_SCENARIOS.includes(command.scenario)) reject('INVALID_SCENARIO', '运行情景不存在');
        next.operationsScenario = command.scenario;
        break;
    case 'business.scenario':
        if (!BUSINESS_SCENARIOS.includes(command.scenario)) reject('INVALID_SCENARIO', '工序情景不存在');
        next.businessScenario = command.scenario;
        break;
    case 'business.date':
        next.businessDate = command.date;
        break;
    case 'production.enter':
        if (state.mode === 'production') return next;
        next.operationsResume = { ...next.operations };
        next.operations.playing = false;
        next.production = createClock(state.production.durationSeconds, nowMs, true);
        next.mode = 'production';
        break;
    case 'production.exit':
        if (state.mode !== 'production') return next;
        // 恢复进入前的采样位置和播放开关，讲解消耗的墙钟不能推进运输或巡视。
        next.operations = { ...state.operationsResume!, anchorTimeMs: nowMs };
        next.operationsResume = null;
        next.production.playing = false;
        next.mode = 'operations';
        break;
    case 'production.play':
    case 'production.pause':
    case 'production.seek':
        if (state.mode !== 'production') reject('PRODUCTION_INACTIVE', '请先进入生产讲解');
        next.production = command.type === 'production.seek'
            ? seekClock(state.production, command.seconds, nowMs, false)
            : setClockPlaying(state.production, command.type === 'production.play', nowMs);
        break;
    case 'operations.recover': {
        assertOperationsWritable(state);
        if (!profile) reject('PROFILE_REQUIRED', '当前业务配置尚未就绪');
        const snapshot = sampleSession(state, nowMs, profile);
        const entity = snapshot.objects.find(item => item.id === command.id);
        if (!entity) reject('ENTITY_NOT_FOUND', '运行对象不存在');
        if (!entity.issue) reject('SIGNAL_NOT_ACTIVE', '当前对象没有激活异常');
        const event = { id: command.id, at: snapshot.operations.seconds, generation: state.generation };
        next.recovery = { ...state.recovery, [state.operationsScenario]: [...state.recovery[state.operationsScenario], event] };
        break;
    }
    case 'inspection.command': {
        assertOperationsWritable(state);
        if (!profile) reject('PROFILE_REQUIRED', '当前业务配置尚未就绪');
        const snapshot = sampleSession(state, nowMs, profile);
        const item = snapshot.objects.find(entity => entity.id === command.id);
        if (!item || !profile.inspectors.some(inspector => inspector.id === command.id)) reject('INSPECTOR_NOT_FOUND', '巡视对象不存在');
        const atStation = item.complete || item.status === '待命';
        if (!['online', 'offline'].includes(command.action) && item.offline) reject('INSPECTOR_OFFLINE', '对象当前离线，请先恢复通信');
        if (['start', 'route'].includes(command.action) && !atStation) reject('INSPECTOR_BUSY', '仅在待命或任务完成时可以启动或切换路线');
        if (['pause', 'resume', 'return'].includes(command.action) && atStation) reject('INSPECTION_INACTIVE', '当前没有正在执行的巡视任务');
        if ((command.action === 'route' || command.routeId) && !profile.inspectionRoutes.some(route => route.id === command.routeId && route.type === item.type)) {
            reject('INVALID_INSPECTION_ROUTE', '路线不存在或不适用于当前对象');
        }
        if (command.action === 'return' && item.returning) reject('ALREADY_RETURNING', '对象已经在返回途中');
        if (command.action === 'pause' && item.paused || command.action === 'resume' && !item.paused) return next;
        next.inspectionCommands = [...state.inspectionCommands, {
            id: command.id, at: snapshot.operations.seconds, action: command.action,
            ...(command.routeId ? { routeId: command.routeId } : {}), generation: state.generation
        }];
        break;
    }
    default:
        reject('UNKNOWN_SESSION_COMMAND', '会话命令不存在');
    }
    return next;
}

export function assertOperationsWritable(state: IndustrialSessionState): void {
    if (state.operations.replay) reject('OPERATIONS_REPLAY_READONLY', '运行回放只读，请重新演示后操作');
}
