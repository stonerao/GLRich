import { createMetadata as InspectionPatrol } from './descriptors/InspectionPatrol.js';
import { createMetadata as ProductionFlow } from './descriptors/ProductionFlow.js';
import { createMetadata as InstancedVegetation } from './descriptors/InstancedVegetation.js';
import { createMetadata as IFCLoader } from './descriptors/IFCLoader.js';
import { createMetadata as TextureLoader } from './descriptors/TextureLoader.js';
import { createMetadata as Weather } from './descriptors/Weather.js';
import { createMetadata as InstancedModel } from './descriptors/InstancedModel.js';
import { createMetadata as ShaderMaterial } from './descriptors/ShaderMaterial.js';
import { createMetadata as DXFLoader } from './descriptors/DXFLoader.js';
import { createMetadata as BVHQuery } from './descriptors/BVHQuery.js';
import { createMetadata as Pipeline } from './descriptors/Pipeline.js';
import { createMetadata as EnvironmentEffect } from './descriptors/EnvironmentEffect.js';
import { createMetadata as FireEffect } from './descriptors/FireEffect.js';
import { createMetadata as Ocean } from './descriptors/Ocean.js';
import { createMetadata as DeviceFocusController } from './descriptors/DeviceFocusController.js';
import { createMetadata as PathTracer } from './descriptors/PathTracer.js';
import { createMetadata as ImageMarker } from './descriptors/ImageMarker.js';
import { createMetadata as AxesHelper } from './descriptors/AxesHelper.js';
import { createMetadata as CameraAnimation } from './descriptors/CameraAnimation.js';
import { createMetadata as WaterEffect } from './descriptors/WaterEffect.js';
import { createMetadata as AreaBlock } from './descriptors/AreaBlock.js';
import { createMetadata as BoundingBoxHelper } from './descriptors/BoundingBoxHelper.js';
import { createMetadata as BuildingEditor } from './descriptors/BuildingEditor.js';
import { createMetadata as CameraJump } from './descriptors/CameraJump.js';
import { createMetadata as CameraPointManager } from './descriptors/CameraPointManager.js';
import { createMetadata as CameraTour } from './descriptors/CameraTour.js';
import { createMetadata as DeviceExplodedView } from './descriptors/DeviceExplodedView.js';
import { createMetadata as ExplodedView } from './descriptors/ExplodedView.js';
import { createMetadata as ExtrudedPolygon } from './descriptors/ExtrudedPolygon.js';
import { createMetadata as FirstPersonControls } from './descriptors/FirstPersonControls.js';
import { createMetadata as FlyControls } from './descriptors/FlyControls.js';
import { createMetadata as GISMapLoader } from './descriptors/GISMapLoader.js';
import { createMetadata as GaussianSplatLoader } from './descriptors/GaussianSplatLoader.js';
import { createMetadata as GeoJSONLoader } from './descriptors/GeoJSONLoader.js';
import { createMetadata as GridHelper } from './descriptors/GridHelper.js';
import { createMetadata as HDRLoader } from './descriptors/HDRLoader.js';
import { createMetadata as Heatmap } from './descriptors/Heatmap.js';
import { createMetadata as Label3D } from './descriptors/Label3D.js';
import { createMetadata as MarkArea } from './descriptors/MarkArea.js';
import { createMetadata as MarkLine } from './descriptors/MarkLine.js';
import { createMetadata as MarkPoint } from './descriptors/MarkPoint.js';
import { createMetadata as Mesh } from './descriptors/Mesh.js';
import { createMetadata as MigrationLine } from './descriptors/MigrationLine.js';
import { createMetadata as ModelAnimation } from './descriptors/ModelAnimation.js';
import { createMetadata as ModelEffect } from './descriptors/ModelEffect.js';
import { createMetadata as ModelLoader } from './descriptors/ModelLoader.js';
import { createMetadata as MultiPathAnimation } from './descriptors/MultiPathAnimation.js';
import { createMetadata as RailTrainPlayback } from './descriptors/RailTrainPlayback.js';
import { createMetadata as FireDrill } from './descriptors/FireDrill.js';
import {
    createTicketGatesMetadata as StationTicketGates,
    createDepartureBoardsMetadata as StationDepartureBoards,
    createServiceDesksMetadata as StationServiceDesks,
} from './descriptors/StationFacilities.js';
import { createMetadata as ParticleSystem } from './descriptors/ParticleSystem.js';
import { createMetadata as PathAnimation } from './descriptors/PathAnimation.js';
import { createMetadata as PointTypeMarkerManager } from './descriptors/PointTypeMarkerManager.js';
import { createMetadata as PostProcessing } from './descriptors/PostProcessing.js';
import { createMetadata as RealtimeEntityTracker } from './descriptors/RealtimeEntityTracker.js';
import { createMetadata as Tiles3DLoader } from './descriptors/Tiles3DLoader.js';
import { createMetadata as TrafficRoadsideDeviceManager } from './descriptors/TrafficRoadsideDeviceManager.js';
import { createMetadata as TrajectoryMove } from './descriptors/TrajectoryMove.js';
import { createMetadata as TransformControls } from './descriptors/TransformControls.js';
import { createMetadata as WeatherClouds } from './descriptors/WeatherClouds.js';
import { createMetadata as WeatherLighting } from './descriptors/WeatherLighting.js';

/** @type {Readonly<Record<string, () => import('./types.js').ComponentMetadata>>} */
const factories = Object.freeze({ InstancedVegetation, ProductionFlow, ImageMarker, PathTracer, DeviceFocusController, Ocean, FireEffect, EnvironmentEffect, Pipeline, BVHQuery, DXFLoader, InstancedModel, ShaderMaterial, Weather, TextureLoader, AxesHelper, CameraAnimation, WaterEffect, AreaBlock, BoundingBoxHelper, BuildingEditor, CameraJump, CameraPointManager, CameraTour, DeviceExplodedView, ExplodedView, ExtrudedPolygon, FirstPersonControls, FlyControls, GISMapLoader, GaussianSplatLoader, GeoJSONLoader, GridHelper, HDRLoader, Heatmap, IFCLoader, InspectionPatrol, Label3D, MarkArea, MarkLine, MarkPoint, Mesh, MigrationLine, ModelAnimation, ModelEffect, ModelLoader, MultiPathAnimation, RailTrainPlayback, FireDrill, StationTicketGates, StationDepartureBoards, StationServiceDesks, ParticleSystem, PathAnimation, PointTypeMarkerManager, PostProcessing, RealtimeEntityTracker, Tiles3DLoader, TrafficRoadsideDeviceManager, TrajectoryMove, TransformControls, WeatherClouds, WeatherLighting });

export const componentMetadataTypes = Object.freeze(Object.keys(factories));

/** @typedef {import('./types.js').ComponentMetadata} ComponentMetadata */
/** @typedef {import('./types.js').ComponentConfigField} ComponentConfigField */
/** @typedef {import('./types.js').ComponentMethodMetadata} ComponentMethodMetadata */
/** @typedef {import('./types.js').ComponentMethodParameter} ComponentMethodParameter */
/** @typedef {import('./types.js').ComponentEventMetadata} ComponentEventMetadata */
/** @typedef {import('./types.js').ComponentSummary} ComponentSummary */

/**
 * SDK 及编辑器元数据工厂；目录收录不代表运行时注册或产品允许添加。
 * @param {string} type
 * @returns {ComponentMetadata | null}
 */
export function createComponentMetadata(type) {
    return Object.hasOwn(factories, type) ? factories[type]() : null;
}

/**
 * 按标识、名称、描述或方法名匹配全部空白分隔关键词；精确类型匹配优先。
 * 结果只包含摘要，完整字段通过 createComponentMetadata(type) 按需读取。
 * @param {string} [query]
 * @param {{category?: string, limit?: number}} [options]
 * @returns {{total: number, items: ComponentSummary[]}}
 */
export function searchComponentMetadata(query = '', { category, limit = 20 } = {}) {
    if (!Number.isInteger(limit) || limit < 0) throw new RangeError('limit must be a non-negative integer');
    const normalized = query.trim().toLowerCase();
    const words = normalized.split(/\s+/).filter(Boolean);
    const matches = componentMetadataTypes.flatMap((type) => {
        const metadata = factories[type]();
        if (category !== undefined && metadata.category !== category) return [];
        const { displayName, description } = metadata;
        const methods = (metadata.methods || []).map((method) => method.name);
        const text = [type, displayName, description, ...methods].join(' ').toLowerCase();
        return words.every((word) => text.includes(word))
            ? [{ type, displayName, description, category: metadata.category, methods }] : [];
    });
    matches.sort((a, b) => Number(b.type.toLowerCase() === normalized) - Number(a.type.toLowerCase() === normalized)
        || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    return { total: matches.length, items: matches.slice(0, limit) };
}

export { geojsonCityDemo, cloneGeojsonCityDemo } from './defaults/geojsonCityDemo.js';
export { validateSkyConfig } from './defaults/WeatherCloudsSky.js';
export { validateVisualConfig } from './defaults/WeatherLightingVisual.js';
export { resolveWaterConfig, waterPresets } from '../effects/WaterEffect/presets.js';
export { configureWalk } from './defaults/FirstPersonControls.js';
export { configuration as configureVegetation } from '../landscape/InstancedVegetation/configuration.js';
export { configureProduction } from '../production/ProductionFlow/configuration.js';
export { validateProductionRuntime } from './defaults/ProductionRuntime.js';
export { validateIndustrialTracking } from '../tracking/RealtimeEntityTracker/industrial/config.js';

export { buildDeviceNodeTree, flattenDeviceNodeTree, dedupeDeviceNodeKeys } from '../effects/DeviceExplodedView/tree.js';

export { resolveFloorConfig, resolveFloorOrder } from '../effects/ExplodedView/configuration.js';
export { cameraPointIdentity, validateCameraPointNames } from '../markers/CameraPointManager/configuration.js';
export { configureModelSurface } from '../loaders/ModelLoader/surfaceProfile/configuration.js';
export { validateBakedLightingConfig } from '../loaders/ModelLoader/surfaceProfile/configuration.js';
export { createCameraPoint, validateCameraPoints } from '../markers/CameraPointManager/points.js';
