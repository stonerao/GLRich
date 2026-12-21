import { createComponentMetadata } from '@w3d/components/catalog';
import type { W3DComponent } from '../../core/index.js';
import { advancedField } from './schema.js';

export type PropertySection = 'basic' | 'transform' | 'advanced' | 'data' | 'model' | 'structure' | 'surface' | 'governance' | 'bim' | 'geojson' | 'traffic-devices' | 'traffic-coordinates' | 'marker-types' | 'camera' | 'trajectory' | 'floors' | 'device' | 'post' | 'water' | 'production' | 'walk' | 'vegetation' | 'visual' | 'label-layout' | 'tracker';
export interface ComponentEditorSectionParams { componentId?: string; id?: string; section?: string }
const aliases: Record<string, PropertySection> = {
    properties: 'basic', advancedraw: 'advanced', modelloader: 'model', modelbim: 'bim', modelstructure: 'structure', modelgovernance: 'governance',
    geojsonloader: 'geojson', trafficdevices: 'traffic-devices', pointtypemarker: 'marker-types', camerapoints: 'camera', trajectorymove: 'trajectory',
    explodedview: 'floors', deviceexplodedview: 'device', postprocessing: 'post', watereffect: 'water', productionflow: 'production', firstpersonwalk: 'walk',
    weatherlighting: 'visual', labellayout: 'label-layout', entitytracker: 'tracker'
};
const componentSections: Record<string, string[]> = {
    ModelLoader: ['model', 'structure', 'surface', 'governance', 'bim'], GeoJSONLoader: ['geojson'], TrafficRoadsideDeviceManager: ['traffic-devices', 'traffic-coordinates'],
    PointTypeMarkerManager: ['marker-types'], CameraPointManager: ['camera'], TrajectoryMove: ['trajectory'], InspectionPatrol: ['trajectory'], ExplodedView: ['floors'],
    DeviceExplodedView: ['device'], PostProcessing: ['post'], WaterEffect: ['water'], ProductionFlow: ['production'], FirstPersonControls: ['walk'],
    InstancedVegetation: ['vegetation'], WeatherLighting: ['visual'], Label3D: ['label-layout'], RealtimeEntityTracker: ['tracker']
};
export function componentEditorSection(component: W3DComponent, section = 'properties'): PropertySection {
    const key = section.trim() || 'properties', target = aliases[key] || key;
    if (target === 'basic') return component.type === 'PostProcessing' ? 'post' : component.type === 'WaterEffect' ? 'water' : 'basic';
    if (target === 'transform' || target === 'data') return target;
    if (target === 'advanced') {
        if (!['PostProcessing', 'WaterEffect'].includes(component.type) && createComponentMetadata(component.type)?.configSchema?.some(field => advancedField(component, field))) return target;
    } else if (componentSections[component.type]?.includes(target)) return target as PropertySection;
    throw new Error('该组件没有配置区块：' + key);
}
