import type { ComponentConfigField } from '@w3d/components/catalog';
import { asRecord, readPath, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { bindingComponent } from '../../core/references.js';

export interface InspectorField extends ComponentConfigField { category?: string; hiddenInBasicPanel?: boolean; hidden?: boolean; advancedRaw?: boolean; control?: string; placeholder?: string; labels?: string[] }
export interface FieldOption { value: unknown; label: string }
export function propertyNumberValue(value: unknown, fallback: unknown = 0): number {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
    const defaultNumber = Number(fallback);
    return Number.isFinite(defaultNumber) ? defaultNumber : 0;
}

export function labelCollectionField(component: W3DComponent, field: InspectorField): boolean {
    return field.key === 'labels' && (component.type === 'Label3D' || Array.isArray(component.config.labels) && component.config.globalConfig !== null && typeof component.config.globalConfig === 'object');
}
const hiddenFields: Record<string, string[]> = { CameraPointManager: ['types', 'typeStyles', 'eventConfig', 'videoModalStyle', 'points'], PointTypeMarkerManager: ['types', 'points', 'dataSnapshot', 'dataMapping', 'stateStyles'], TrajectoryMove: ['points'], InspectionPatrol: ['points'], BuildingEditor: ['points'] };
const geoFields = new Set(['sourceType', 'url', 'regionKey', 'regionNameKey', 'coordinateSystem.center', 'coordinateSystem.fitSize', 'geometry.height', 'style.topColor', 'style.sideColor', 'style.lineColor', 'style.opacity', 'visualMapping.enabled', 'visualMapping.field', 'label.enabled', 'label.field', 'interaction.focusOnClick']);
const migrationFields = new Set(['globalConfig.type', 'globalConfig.pathMode', 'timeSource', 'interactionMode', 'lines', 'globalConfig.color', 'globalConfig.lineWidth', 'globalConfig.speed', 'globalConfig.duration', 'globalConfig.loop', 'globalConfig.autoStart', 'globalConfig.texture', 'globalConfig.alphaTexture', 'globalConfig.textureRepeat', 'globalConfig.direction', 'globalConfig.dashArray', 'globalConfig.dashRatio', 'globalConfig.widthMode', 'globalConfig.taperRatio', 'globalConfig.sizeAttenuation', 'globalConfig.blending', 'globalConfig.depthTest', 'globalConfig.segments']);
const collectionFields: Record<string, string[]> = { AreaBlock: ['areas'], Label3D: ['labels'], MigrationLine: ['lines'], MultiPathAnimation: ['paths'], Heatmap: ['data', 'colors', 'thresholds'], CameraTour: ['views'] };
export const advancedField = (component: W3DComponent, field: InspectorField) => collectionFields[component.type]?.includes(field.key) ? false : Boolean(field.hidden || field.hiddenInBasicPanel || hiddenFields[component.type]?.includes(field.key) || field.type === 'json' || field.type === 'array');
export function visibleField(component: W3DComponent, field: InspectorField): boolean {
    const key = field.key, config = component.config;
    if (component.type === 'InstancedModel' && key === 'modelUrl') return asRecord(config.stationFacilities).preset !== 'yiwuStation';
    if (component.type === 'InstancedModel' && key.startsWith('stationFacilities.') && key !== 'stationFacilities.preset') {
        const { preset, departureBoards } = asRecord(config.stationFacilities);
        return preset === 'yiwuStation' && (key !== 'stationFacilities.rotateTimetable' || departureBoards !== false);
    }
    if (component.type === 'Heatmap') {
        if (['surfaceTarget.componentId', 'surfaceTarget.meshName'].includes(key)) return (config.renderMode || 'plane') === 'surface';
        if (key === 'padding') return (config.renderMode || 'plane') === 'plane';
        if (['pointMarkerSize', 'pointMarkerOpacity'].includes(key)) return Boolean(config.showPointMarkers);
    }
    if (component.type === 'MigrationLine') return migrationFields.has(key);
    if (component.type === 'GeoJSONLoader') {
        if (!geoFields.has(key)) return false;
        if (key === 'url') return config.sourceType === 'url';
        if (key === 'visualMapping.field') return asRecord(config.visualMapping).enabled !== false;
        if (key === 'label.field') return asRecord(config.label).enabled !== false;
    }
    if (component.type !== 'CameraJump') return true;
    if (['targetType', 'distance', 'direction.x', 'direction.y', 'direction.z', 'duration', 'speed', 'easing', 'autoLookAt', 'autoStart'].includes(key)) return true;
    const target = config.targetType || 'mesh';
    if (target === 'mesh') return ['meshTarget.componentId', 'meshTarget.meshName'].includes(key);
    if (target === 'label') return ['labelTarget.componentId', 'labelTarget.labelId'].includes(key);
    if (target === 'point') return asRecord(config.pointTarget).source === 'manager' ? ['pointTarget.source', 'pointTarget.pointId'].includes(key) : ['pointTarget.source', 'pointTarget.position.x', 'pointTarget.position.y', 'pointTarget.position.z'].includes(key);
    return false;
}
export function fieldOptions(component: W3DComponent, field: InspectorField, project: W3DProject, runtime: W3DRuntime | null): FieldOption[] | undefined {
    const key = field.key, components = project.components;
    const models = () => [{ value: '', label: '未选择模型' }, ...components.filter(item => item.type === 'ModelLoader').map(item => ({ value: item.id, label: item.name + ' (' + item.id + ')' }))];
    const labels = () => [{ value: '', label: '未选择标签组件' }, ...components.filter(item => item.type === 'Label3D').map(item => ({ value: item.id, label: item.name + ' (' + item.id + ')' }))];
    const mesh = (reference: unknown) => {
        const model = bindingComponent(components, reference, 'ModelLoader');
        const instance = model && runtime?.getScene()?.componentManager.get(model.name) as unknown as { getAllMeshes?: () => { name?: string }[] } | null;
        return [{ value: '', label: '未选择 Mesh' }, ...[...new Set((instance?.getAllMeshes?.() || []).map(item => String(item.name || '').trim()).filter(Boolean))].map(name => ({ value: name, label: name }))];
    };
    if (component.type === 'CameraJump') {
        if (key === 'meshTarget.componentId') return models();
        if (key === 'meshTarget.meshName') return mesh(readPath(component.config, 'meshTarget.componentId'));
        if (key === 'labelTarget.componentId') return labels();
        if (key === 'labelTarget.labelId') {
            const target = bindingComponent(components, readPath(component.config, 'labelTarget.componentId'), 'Label3D');
            const instance = target && runtime?.getScene()?.componentManager.get(target.name) as unknown as { getAllLabels?: () => Config[] } | null;
            const values = instance?.getAllLabels?.() || (Array.isArray(target?.config.labels) ? target.config.labels as Config[] : []);
            return [{ value: '', label: '未选择标签' }, ...values.filter(item => item.id !== undefined && item.id !== null && item.id !== '').map((item, index) => ({ value: String(item.id), label: String(item.label || '标签 ' + (index + 1)) + ' (' + item.id + ')' }))];
        }
        if (key === 'pointTarget.pointId') {
            const ui = asRecord(project.ui), values = Array.isArray(ui.buildingPoints) ? ui.buildingPoints as Config[] : [];
            return [{ value: '', label: '未选择点位' }, ...values.map((item, index) => ({ value: String(item.id ?? 'point_' + index), label: String(item.name || '点位' + (index + 1)) + ' (' + String(item.id ?? 'point_' + index) + ')' }))];
        }
    }
    if (component.type === 'Heatmap') {
        if (key === 'surfaceTarget.componentId') return models();
        if (key === 'surfaceTarget.meshName') return mesh(readPath(component.config, 'surfaceTarget.componentId'));
    }
    if (component.type === 'ModelEffect' && key === 'modelLoaderId') return models();
    return field.options;
}
export function parsePoints(text: string): number[][] { return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => line.split(/[,\s，]+/).map(Number).filter(Number.isFinite)).filter(items => items.length >= 2).map(items => [items[0], items[1]]); }
export function formatPoints(value: unknown): string { return (Array.isArray(value) ? value : []).filter(Array.isArray).map(point => (Number(point[0]) || 0) + ', ' + (Number(point.length > 2 ? point[2] : point[1]) || 0)).join('\n'); }
