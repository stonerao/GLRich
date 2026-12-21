export type PlaybackRate = 1 | 5 | 20;
export type OperationsScenario = 'normal' | 'incident';
export type BusinessScenario = 'normal' | 'dissolve' | 'rawmaterial' | 'decompose' | 'storage' | 'missing' | 'maintenance';
export type InspectionAction = 'start' | 'pause' | 'resume' | 'return' | 'route' | 'online' | 'offline';

export interface ClockState {
    anchorSeconds: number;
    anchorTimeMs: number;
    durationSeconds: number;
    rate: PlaybackRate;
    playing: boolean;
    replay: boolean;
}

export interface RecoveryEvent {
    id: string;
    at: number;
    generation: number;
}

export interface InspectionCommand {
    id: string;
    at: number;
    action: InspectionAction;
    routeId?: string;
    generation: number;
}

export interface IndustrialSessionState {
    sessionId: string;
    businessProjectId: string;
    configVersion: string;
    policyVersion: string;
    operationsScenario: OperationsScenario;
    businessScenario: BusinessScenario;
    businessDate: string;
    generation: number;
    operations: ClockState;
    production: ClockState;
    mode: 'operations' | 'production';
    operationsResume: ClockState | null;
    recovery: Record<OperationsScenario, RecoveryEvent[]>;
    inspectionCommands: InspectionCommand[];
}

export interface IndustrialSessionInput {
    sessionId: string;
    businessProjectId: string;
    configVersion: string;
    businessDate: string;
    policyVersion?: string;
    operationsScenario?: OperationsScenario;
    businessScenario?: BusinessScenario;
    playing?: boolean;
    operationsDuration?: number;
    productionDuration?: number;
}

export type SessionCommand =
    | { type: 'operations.play' | 'operations.pause' | 'operations.restart' }
    | { type: 'operations.rate'; rate: PlaybackRate }
    | { type: 'operations.seek' | 'production.seek'; seconds: number }
    | { type: 'operations.scenario'; scenario: OperationsScenario }
    | { type: 'business.scenario'; scenario: BusinessScenario }
    | { type: 'business.date'; date: string }
    | { type: 'production.enter' | 'production.exit' | 'production.play' | 'production.pause' }
    | { type: 'inspection.command'; id: string; action: InspectionAction; routeId?: string }
    | { type: 'operations.recover'; id: string };

export interface SampledEntity {
    id: string;
    type: string;
    entityId?: string;
    issue?: string;
    offline?: boolean;
    paused?: boolean;
    returning?: boolean;
    complete?: boolean;
    status: string;
    [key: string]: unknown;
}

export interface IndustrialProfile {
    sampleObjects: (seconds: number, scenario: OperationsScenario, recovery: RecoveryEvent[], commands: InspectionCommand[]) => SampledEntity[];
    inspectionRoutes: ReadonlyArray<{ id: string; type: string; points?: ReadonlyArray<ReadonlyArray<number>> }>;
    inspectors: ReadonlyArray<{ id: string; type: string; routeId: string; home?: ReadonlyArray<number> }>;
    operationsRates?: ReadonlyArray<PlaybackRate>;
}

export type TaskStatus = 'pending' | 'processing' | 'review' | 'completed';
export type TaskOrigin = 'operations' | 'business';

export interface TaskIdentity {
    businessProjectId: string;
    originSessionId: string;
    entityId: string;
    alarmId?: string;
    origin: TaskOrigin;
    scenario: string;
    configVersion: string;
    policyVersion: string;
    generation: number;
}

export interface IndustrialTask extends TaskIdentity {
    id: string;
    status: TaskStatus;
}

export interface BusinessWriteContext {
    session: IndustrialSessionState;
    today: string;
    entryDomain: TaskOrigin;
}

export interface AlarmState {
    id: string;
    businessProjectId: string;
    originSessionId: string;
    signalState: 'active' | 'recovered';
    handlingState: 'pending' | 'acknowledged' | 'processing' | 'completed';
}

export type AlarmAction = 'acknowledge' | 'process' | 'recover' | 'complete';
