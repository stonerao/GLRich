import type { IndustrialRuntimeConfig } from './config.js';
import type { IndustrialProfile, IndustrialSessionState, InspectionCommand, OperationsScenario, RecoveryEvent, SampledEntity } from '../types.js';
import type { sampleSession } from '../session.js';
import type { BusinessEntity, BusinessQuery, DatedTask } from '../alumina/queries.js';
import type { BusinessCalendarContext } from '../calendar.js';

export interface BusinessAlarm {
    id: string;
    entityId: string;
    message: string;
    severity: string;
    occurredAt: string;
    signalState: 'active' | 'recovered';
    handlingState: 'pending' | 'acknowledged' | 'processing' | 'completed';
    recoveredAt?: string;
    records: Array<Record<string, unknown>>;
    [key: string]: unknown;
}
export type BusinessSample = BusinessEntity & { alarm: BusinessAlarm | null };
export type SavedAlarms = Record<string, Partial<BusinessAlarm>>;
export interface RuntimeObject { id: string; type: string; [key: string]: unknown }
export interface InspectorDefinition extends RuntimeObject { type: 'drone' | 'robot'; routeId: string; home: number[]; speed: number; verticalSpeed?: number }
export interface RuntimeRoute { id: string; name: string; points: number[][]; [key: string]: unknown }
export interface InspectorRoute extends RuntimeRoute { type: 'drone' | 'robot'; observations: Record<string, { entityId: string; name: string; position: number[]; processId: string }> }
export interface ProductionFrame { time: number; phase: 'overview' | 'chapter' | 'complete'; index: number; local: number; branch: string }
export interface BusinessLedger { opening: number; incoming: number; outgoing: number; closing: number; records: Array<Record<string, unknown>> }
export interface BusinessSummary { name: string; value: number | null; unit: string; quality?: string }
export interface CameraSource {
    readonly id: string;
    readonly name: string;
    readonly type: 'camera';
    readonly cameraIndexCode: string;
    readonly deviceCode: string;
    readonly area: string;
    readonly source: string;
    readonly planned: boolean;
    readonly position: readonly [number, number, number];
    readonly businessPosition: readonly [number, number, number];
    readonly iconStyle: 'badge' | 'flat' | 'pin';
    readonly status: 'normal' | 'alarm' | 'offline';
    readonly heading: number;
    readonly tilt: number;
    readonly fov: number;
    readonly range: number;
    readonly mountHeight: number;
    readonly baseY: number;
    readonly streamUrl: string;
    readonly linkedEntityIds?: readonly string[];
}

export interface CompiledIndustrialProfile extends IndustrialProfile {
    readonly config: IndustrialRuntimeConfig;
    readonly vehicles: RuntimeObject[];
    readonly personnel: RuntimeObject[];
    readonly devices: RuntimeObject[];
    readonly inspectors: InspectorDefinition[];
    readonly routes: RuntimeRoute[];
    readonly inspectionRoutes: InspectorRoute[];
    readonly operationObjects: RuntimeObject[];
    readonly entities: BusinessEntity[];
    readonly processEntities: BusinessEntity[];
    readonly cameraPoints: Array<Record<string, unknown>>;
    readonly cameraSources: readonly CameraSource[];
    readonly processes: IndustrialRuntimeConfig['processes'];
    readonly flowDuration: number;
    readonly chapterCount: number;
    readonly introductionDuration: number;
    readonly chapterDuration: number;
    readonly productionStages: Array<Record<string, unknown>>;
    readonly processNodes: Array<Record<string, unknown>>;
    readonly flowBranches: Array<Record<string, unknown>>;
    readonly productionLinks: Array<Record<string, unknown>>;
    readonly flowMaterials: Record<string, Record<string, unknown>>;
    readonly linkMaterials: Record<string, string>;
    readonly flowColors: Record<string, string>;
    sampleObjects(seconds: number, scenario?: OperationsScenario, recovery?: RecoveryEvent[], commands?: InspectionCommand[]): SampledEntity[];
    sampleMovement(item: RuntimeObject, seconds: number): { position: number[]; heading: number; speed: number; status: string; loaded: boolean; trips: number; progress: number };
    historyPoints(item: RuntimeObject, seconds: number): number[][];
    sampleInspector(item: InspectorDefinition, seconds: number, commands?: InspectionCommand[]): SampledEntity;
    sampleInspectors(seconds: number, commands?: InspectionCommand[]): SampledEntity[];
    inspectionHistory(item: InspectorDefinition, seconds: number, commands?: InspectionCommand[], range?: 'recent' | 'mission'): number[][];
    sampleFlow(seconds: number): ProductionFrame;
    sampleSession(state: IndustrialSessionState, nowMs: number): ReturnType<typeof sampleSession> & { flow: ProductionFrame };
    chapterStart(index: number): number;
    productionData(frame: ProductionFrame): (Record<string, unknown> & { index: number; branch: string; entityRef: string; processId: string; sourceName: string; source: string; metrics: BusinessEntity['metrics'] }) | null;
    getEntities(processId: string, scenario: BusinessQuery['scenario'], date: string, saved: SavedAlarms | undefined, inspections: BusinessQuery['inspections'] | undefined, context: BusinessCalendarContext): BusinessEntity[];
    getCameras(scenario: BusinessQuery['scenario']): BusinessEntity[];
    getSummary(processId: string, scenario: BusinessQuery['scenario'], date: string, saved: SavedAlarms | undefined, context: BusinessCalendarContext): BusinessSummary[];
    getTrend(entity: BusinessEntity, metric: BusinessEntity['metrics'][number], endDate: string, days: number | undefined, scenario: BusinessQuery['scenario'] | undefined, saved: SavedAlarms | undefined, inspections: BusinessQuery['inspections'] | undefined, context: BusinessCalendarContext): Array<{ time: string; value: number | null }>;
    getAlarm(entity: BusinessEntity, scenario: BusinessQuery['scenario'], saved: SavedAlarms, date: string): BusinessAlarm | null;
    getLedger(entity: BusinessEntity, date: string): BusinessLedger | null;
    getBusinessRecords(entity: BusinessEntity, feature: string, date: string): Array<Record<string, unknown>>;
    sampleDashboard(input: { today: string; timeZone: string; metricRef?: string; days?: 7 | 30 }): Record<string, any> | null;
    sampleBusinessEntities(input: BusinessQuery): BusinessSample[];
    getBusinessEntity(ref: string, input: Omit<BusinessQuery, 'processId'>): BusinessSample | undefined;
    sampleBusinessWorkspace(input: BusinessQuery & { tasks: DatedTask[]; nowMs: number }): { entities: Array<BusinessSample & { taskCount: number; overdueCount: number; inspectionState: string }>; tasks: DatedTask[]; inspections: NonNullable<BusinessQuery['inspections']>; historical: boolean };
}
