/** @type {Record<string, Record<string, string>>} */
export const w3dComponentIdFields = {
    CameraJump: { 'meshTarget.componentId': 'ModelLoader', 'labelTarget.componentId': 'Label3D' },
    Heatmap: { 'surfaceTarget.componentId': 'ModelLoader' },
    DeviceExplodedView: { selectedLoaderId: 'ModelLoader' },
    ExplodedView: { selectedLoaderId: 'ModelLoader' },
    ModelEffect: { modelLoaderId: 'ModelLoader' },
};

/** @type {Record<string, Record<string, string>>} */
export const w3dComponentNameFields = { WaterEffect: { modelRef: 'ModelLoader' } };

const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const readPath = (value, path) => path.reduce((source, key) => record(source)[key], value);

/**
 * @param {string} type
 * @param {Record<string, unknown>} config
 * @returns {{ path: string[], reference: unknown, type: string }[]}
 */
export function w3dComponentConfigReferences(type, config) {
    const fields = { ...w3dComponentIdFields[type], ...w3dComponentNameFields[type] };
    const references = Object.entries(fields).map(([field, targetType]) => {
        const path = field.split('.');
        return { path, reference: readPath(config, path), type: targetType };
    });
    const model = (path, reference) => references.push({ path, reference, type: 'ModelLoader' });
    if (type === 'ExplodedView') {
        for (const [key, floor] of Object.entries(record(config.floorMap))) model(['floorMap', key, 'loaderId'], record(floor).loaderId);
    }
    if (type === 'WeatherLighting') {
        const refs = record(config.visual).modelRefs;
        if (Array.isArray(refs)) refs.forEach((ref, index) => model(['visual', 'modelRefs', String(index)], ref));
    }
    if (type === 'ProductionFlow' || type === 'InstancedVegetation') model(['factoryModelRef'], config.factoryModelRef);
    if (type === 'ProductionFlow') model(['vehicleModelRef'], config.vehicleModelRef);
    if (type === 'RealtimeEntityTracker' || type === 'InspectionPatrol') {
        model(['industrial', 'factoryModelRef'], record(config.industrial).factoryModelRef);
    }
    return references;
}
