import { compileIndustrialProfile } from '../profile/compiler.js';
import { createAluminaBusinessRuntime } from '../profile/config.js';
import type { IndustrialSessionState } from '../types.js';

export { entities, processEntities, connections, inspectionRoute } from './entities.js';
export { routes, vehicles, personnel, devices, restrictedZone, operationObjects, typeLabels } from './operations/catalog.js';
export { sampleObjects, sampleMovement, historyPoints } from './operations/simulation.js';
export { inspectionRoutes, inspectors, isInspector } from './inspection/catalog.js';
export { sampleInspector, sampleInspectors, inspectionHistory } from './inspection/simulation.js';
export { buildProgram, sampleProgram, returnPoints, distance, angleDelta } from './inspection/program.js';
export { flowColors, processNodes, productionStages, flowBranches, productionLinks } from './production/catalog.js';
export { productionData, formatProductionValue } from './production/data.js';
export { flowMaterials, linkMaterials } from './production/materials.js';
export { flowDuration, introductionDuration, chapterDuration, chapterCount, chapterStart, sampleFlow } from './production/timeline.js';
export { plantCameraPoints } from './camera-points.js';
export { getEntities, getCameras, getSummary, getTrend, getBusinessRecords, getLedger, getAlarm } from './business.js';
export * from './queries.js';
export { createAluminaBusinessRuntime } from '../profile/config.js';
export type { IndustrialRuntimeConfig } from '../profile/config.js';
export type { CompiledIndustrialProfile, BusinessAlarm, BusinessSample, SavedAlarms, InspectorDefinition, InspectorRoute, ProductionFrame, RuntimeObject, RuntimeRoute, CameraSource } from '../profile/types.js';
export { compileIndustrialProfile } from '../profile/compiler.js';

export const aluminaProfile = compileIndustrialProfile(createAluminaBusinessRuntime());

export function sampleAluminaSession(state: IndustrialSessionState, nowMs: number) {
    return aluminaProfile.sampleSession(state, nowMs);
}
