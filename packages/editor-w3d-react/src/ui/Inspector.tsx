import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Accordion, Checkbox, FieldRow, ScrollableTabsList, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { createComponentMetadata } from '@w3d/components/catalog';
import type { Config, W3DComponent, W3DSession } from '../core/index.js';
import type { W3DRuntime } from '../runtime/scene.js';
import type { AssetPickerRequest } from './ResourcePicker.js';
import { TransformEditor } from './transform/Editor.js';
import { VariableBinding } from './variables/Binding.js';
import { VariableBindingsPanel } from './variables/BindingsPanel.js';
import { PropertyField } from './properties/Field.js';
import { PropertyHeader } from './properties/Header.js';
import { PropertySummaries } from './properties/Summary.js';
import { propertySummaries } from './properties/summaries.js';
import { advancedField, visibleField, type InspectorField } from './properties/schema.js';
import type { PropertySection } from './properties/sections.js';
import { PostProcessingEditor } from './postprocessing/Editor.js';
import { WaterEditor } from './water/Editor.js';
import { WeatherEditor } from './weather/Editor.js';
import { WalkEditor } from './walk/Editor.js';
import { VegetationEditor } from './vegetation/Editor.js';
import { GeojsonEditor } from './geojson/Editor.js';
import { ProductionEditor } from './production/Editor.js';
import { TrackerEditor } from './tracker/Editor.js';
import { DeviceEditor } from './device/Editor.js';
import { FloorEditor } from './floors/Editor.js';
import { TrajectoryEditor } from './trajectory/Editor.js';
import { ModelStructure } from './model/structure/Editor.js';
import { ModelEditor } from './model/editor/Editor.js';
import { ModelInteraction } from './model/selection/Interaction.js';
import { ModelSurface } from './model/surface/Editor.js';
import { ModelGovernance } from './model/governance/Editor.js';
import { ModelBim } from './model/bim/Editor.js';
import { CameraEditor } from './camera/Editor.js';
import { ComponentDataPanel } from './data/Panel.js';
import type { CameraAssets } from './camera/Styles.js';
import { TrafficCoordinateEditor } from './traffic/coordinates/Editor.js';
import { TrafficDeviceEditor } from './traffic/devices/Editor.js';
import { MarkerTypeEditor } from './markers/types/Editor.js';
import { SceneSettingsAI, type SceneComponentSettingsAgent } from './properties/AgentSettings.js';

const modelPropertyTabs = [
    ['basic', '基础属性'], ['model', '模型编辑'], ['structure', '模型结构'],
    ['surface', '工业表面'], ['governance', '大场景治理'], ['bim', 'BIM 映射'],
    ['data', '数据接入'], ['variable-bindings', '变量绑定'], ['advanced', '高级配置'],
] as const;

const modelBasicGroups = [
    { label: '模型资源', keys: ['url', 'colliderOnly'] },
    { label: '渲染', keys: ['replaceMaterial', 'castShadow', 'receiveShadow'] },
    { label: '动画', keys: ['animations', 'autoPlayAnimation'] },
    { label: '交互', keys: ['interactiveMeshes'] },
];

export interface PropertyFocus { componentId: string; sequence: number; section: PropertySection }
export function ComponentInspector({ component, session, runtime = null, focusProperty, assets, openAsset, openBaked, openAreas, openLabels, openPaths, openHeatmap, openTour, settingsAgent, onError }: { component: W3DComponent; session: W3DSession; runtime?: W3DRuntime | null; focusProperty?: PropertyFocus; assets?: CameraAssets; openAsset(request: AssetPickerRequest): void; openBaked?(): void; openAreas?(): void; openLabels?(mode: 'list' | 'layout'): void; openPaths?(kind: 'migration' | 'multi'): void; openHeatmap?(tab: 'data' | 'colors' | 'thresholds'): void; openTour?(): void; settingsAgent?: SceneComponentSettingsAgent; onError(message: string): void }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), [, refresh] = useState(0);
    useEffect(() => {
        if (!runtime) return;
        let active = true, wasReady = false;
        const unsubscribe = runtime.getScene()?.getRuntimeService('readiness').subscribe((state: { renderReady: boolean }) => {
            if (active && state.renderReady && !wasReady) refresh(value => value + 1);
            wasReady = state.renderReady;
        });
        void runtime.ready.then(() => { if (active) refresh(value => value + 1); }).catch(() => {});
        return () => { active = false; unsubscribe?.(); };
    }, [runtime]);
    const metadata = createComponentMetadata(component.type), postProcessing = component.type === 'PostProcessing', waterEffect = component.type === 'WaterEffect', weatherLighting = component.type === 'WeatherLighting', firstPerson = component.type === 'FirstPersonControls', vegetation = component.type === 'InstancedVegetation', geojson = component.type === 'GeoJSONLoader', productionFlow = component.type === 'ProductionFlow', tracker = component.type === 'RealtimeEntityTracker', device = component.type === 'DeviceExplodedView', floors = component.type === 'ExplodedView', camera = component.type === 'CameraPointManager', trajectory = ['TrajectoryMove', 'InspectionPatrol'].includes(component.type);
    const [activeTab, setActiveTab] = useState(postProcessing ? 'post' : waterEffect ? 'water' : weatherLighting ? 'visual' : firstPerson ? 'walk' : vegetation ? 'vegetation' : geojson ? 'geojson' : productionFlow ? 'production' : tracker ? 'tracker' : device ? 'device' : floors ? 'floors' : camera ? 'camera' : trajectory ? 'trajectory' : 'basic');
    const transform = useRef<HTMLDivElement>(null), propertyTabs = useRef<HTMLDivElement>(null);
    const [openSections, setOpenSections] = useState<string[]>(['transform']);
    useEffect(() => {
        if (!focusProperty) return;
        if (focusProperty.section === 'transform') { setOpenSections(keys => keys.includes('transform') ? keys : [...keys, 'transform']); transform.current?.scrollIntoView({ block: 'nearest' }); }
        else setActiveTab(focusProperty.section === 'basic' || focusProperty.section === 'label-layout' ? postProcessing ? 'post' : waterEffect ? 'water' : 'basic' : focusProperty.section);
    }, [focusProperty, postProcessing, waterEffect]);
    useEffect(() => {
        if (!focusProperty || focusProperty.section === 'transform' || focusProperty.section === 'label-layout') return;
        const tab = focusProperty.section === 'basic' ? postProcessing ? 'post' : waterEffect ? 'water' : 'basic' : focusProperty.section;
        if (activeTab === tab) propertyTabs.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [focusProperty, activeTab, postProcessing, waterEffect]);
    const summaries = propertySummaries(component);
    const commit = (config: Config): boolean => {
        try { session.execute({ type: 'update_component', id: component.id, config }); onError(''); return true; }
        catch (reason) { onError(reason instanceof Error ? reason.message : '修改组件失败'); return false; }
    };
    const fields: InspectorField[] = (metadata?.configSchema || []).filter(field => (!weatherLighting || field.key !== 'visualPreset') && (!firstPerson || field.key !== 'walk.enabled')).map(field => component.type === 'CameraTour' && field.key === 'views' ? { ...field, label: '巡游视角', description: '设置巡游顺序、相机位置和镜头参数。' } : field);
    const modelLoader = component.type === 'ModelLoader';
    const fieldsForTab = (advanced: boolean) => fields.filter(field => !['position', 'rotation', 'scale'].includes(field.key) && advancedField(component, field) === advanced && (advanced || visibleField(component, field)));
    const renderField = (field: InspectorField) => {
        const control = modelLoader && field.key === 'interactiveMeshes'
            ? <ModelInteraction component={component} session={session} runtime={runtime} />
            : <PropertyField field={field} component={component} project={snapshot.document} runtime={runtime} disabled={component.locked} commit={commit} openAreas={openAreas} openLabels={openLabels} openPaths={openPaths} openHeatmap={openHeatmap} openTour={openTour}
                openAsset={request => openAsset({ ...request, componentId: component.id })} />;
        if (modelLoader && field.type === 'boolean') return <Fragment key={field.key}>{control}</Fragment>;
        return <FieldRow key={field.key} label={field.label || field.key} hint={field.description} className={modelLoader && field.type === 'asset' ? 'w3dr-model-source-field' : undefined}>{control}</FieldRow>;
    };
    const basicFields = fieldsForTab(false);
    const basicContent = modelLoader ? <div className="w3dr-model-settings">
        {modelBasicGroups.map(group => <fieldset key={group.label} className="w3dr-model-settings-group">
            <legend>{group.label}</legend>
            {group.keys.map(key => {
                const field = basicFields.find(item => item.key === key);
                return field && renderField(field);
            })}
        </fieldset>)}
        {basicFields.filter(field => !modelBasicGroups.some(group => group.keys.includes(field.key))).map(renderField)}
    </div> : basicFields.map(renderField);
    const hasAdvanced = fields.some(field => advancedField(component, field));
    const traffic = component.type === 'TrafficRoadsideDeviceManager';
    const marker = component.type === 'PointTypeMarkerManager';
    return <div ref={propertyTabs} className="w3dr-fields" data-mogl-density="compact">
        <PropertyHeader key={component.id} component={component} displayName={metadata?.displayName || component.type} session={session} runtime={runtime} onError={onError}
            actions={settingsAgent && <SceneSettingsAI component={component} session={session} agent={settingsAgent} descriptors={basicFields}
                disabled={component.locked || !session.canPersist() || snapshot.saving || snapshot.agentExecuting || snapshot.applying} />} />
        <div className="w3dr-state-bindings">{(['visible', 'previewVisible', 'locked'] as const).map(property => <FieldRow key={property} label={property === 'visible' ? '编辑可见' : property === 'previewVisible' ? '预览可见' : '编辑锁定'}><div className="w3dr-state-value"><Checkbox aria-label={property === 'visible' ? '编辑可见' : property === 'previewVisible' ? '预览可见' : '编辑锁定'} checked={component[property]} onCheckedChange={value => session.execute({ type: 'update_component_state', id: component.id, patch: { [property]: value === true } })} /><VariableBinding componentId={component.id} session={session} property={property} disabled={component.locked} /></div></FieldRow>)}</div>
        <div ref={transform} data-property-section="transform"><Accordion value={openSections} onValueChange={setOpenSections} items={[{ key: 'transform', label: '变换', content: <TransformEditor component={component} session={session} commit={commit} /> }]} /></div>
        <Tabs value={activeTab} onValueChange={setActiveTab}>{modelLoader ? <TabsList className="w3dr-model-property-tabs" aria-label="模型属性分类">
            {modelPropertyTabs.filter(([value]) => value !== 'advanced' || hasAdvanced).map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
        </TabsList> : <ScrollableTabsList aria-label="组件属性分类"><TabsTrigger value="data">数据接入</TabsTrigger><TabsTrigger value="variable-bindings">变量绑定</TabsTrigger>{postProcessing ? <TabsTrigger value="post">后期效果</TabsTrigger> : waterEffect ? <TabsTrigger value="water">水面配置</TabsTrigger> : <TabsTrigger value="basic">基础属性</TabsTrigger>}
            {firstPerson && <TabsTrigger value="walk">漫游准备</TabsTrigger>}{vegetation && <TabsTrigger value="vegetation">植被配置</TabsTrigger>}
            {traffic && <><TabsTrigger value="traffic-devices">路侧设备</TabsTrigger><TabsTrigger value="traffic-coordinates">坐标拟合</TabsTrigger></>}
            {marker && <TabsTrigger value="marker-types">点位类型</TabsTrigger>}
            {geojson && <TabsTrigger value="geojson">数据城市</TabsTrigger>}
            {productionFlow && <TabsTrigger value="production">生产工艺</TabsTrigger>}
            {tracker && <TabsTrigger value="tracker">实时实体</TabsTrigger>}
            {device && <TabsTrigger value="device">设备分解</TabsTrigger>}{floors && <TabsTrigger value="floors">楼层爆炸</TabsTrigger>}{camera && <TabsTrigger value="camera">摄像头管理</TabsTrigger>}
            {trajectory && <TabsTrigger value="trajectory">轨迹点位</TabsTrigger>}{weatherLighting && <TabsTrigger value="visual">场景视觉模式</TabsTrigger>}{!postProcessing && !waterEffect && hasAdvanced && <TabsTrigger value="advanced">高级配置</TabsTrigger>}</ScrollableTabsList>}
            <TabsContent value="data"><ComponentDataPanel component={component} session={session} runtime={runtime} /></TabsContent>
            <TabsContent value="variable-bindings"><VariableBindingsPanel component={component} session={session} /></TabsContent>
            {traffic && <TabsContent value="traffic-coordinates"><TrafficCoordinateEditor component={component} session={session} /></TabsContent>}
            {traffic && <TabsContent value="traffic-devices"><TrafficDeviceEditor component={component} session={session} runtime={runtime} assets={assets} /></TabsContent>}
            {marker && <TabsContent value="marker-types"><MarkerTypeEditor component={component} session={session} runtime={runtime} assets={assets} /></TabsContent>}
            {postProcessing ? <TabsContent value="post"><PostProcessingEditor component={component} project={snapshot.document} session={session} onError={onError} /></TabsContent> : waterEffect ? <TabsContent value="water"><WaterEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent> : <><TabsContent value="basic">{basicContent}<PropertySummaries rows={summaries} onAction={action => setActiveTab(({ 'panel:camerapoints': 'camera', 'panel:pointtypemarker': 'marker-types', 'panel:trajectorymove': 'trajectory' })[action])} />{!basicFields.length && !summaries.length && <p className="w3dr-property-message">该组件没有可配置的属性</p>}</TabsContent><TabsContent value="advanced">{fieldsForTab(true).map(renderField)}</TabsContent></>}
            {weatherLighting && <TabsContent value="visual"><WeatherEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent>}
            {firstPerson && <TabsContent value="walk"><WalkEditor component={component} session={session} runtime={runtime} /></TabsContent>}{vegetation && <TabsContent value="vegetation"><VegetationEditor component={component} project={snapshot.document} session={session} runtime={runtime} openAsset={openAsset} /></TabsContent>}
            {geojson && <TabsContent value="geojson"><GeojsonEditor component={component} session={session} runtime={runtime} openAsset={openAsset} /></TabsContent>}
            {productionFlow && <TabsContent value="production"><ProductionEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent>}
            {tracker && <TabsContent value="tracker"><TrackerEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent>}
            {device && <TabsContent value="device"><DeviceEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent>}{floors && <TabsContent value="floors"><FloorEditor component={component} project={snapshot.document} session={session} runtime={runtime} /></TabsContent>}{camera && <TabsContent value="camera"><CameraEditor component={component} session={session} runtime={runtime} assets={assets} /></TabsContent>}
            {trajectory && <TabsContent value="trajectory"><TrajectoryEditor component={component} session={session} runtime={runtime} /></TabsContent>}
            {component.type === 'ModelLoader' && <TabsContent value="structure"><ModelStructure component={component} session={session} runtime={runtime} /></TabsContent>}
            {component.type === 'ModelLoader' && <TabsContent value="model"><ModelEditor component={component} session={session} runtime={runtime} openBaked={openBaked} /></TabsContent>}
            {component.type === 'ModelLoader' && <TabsContent value="surface"><ModelSurface component={component} session={session} runtime={runtime} assets={assets} openBaked={openBaked} /></TabsContent>}
            {component.type === 'ModelLoader' && <TabsContent value="governance"><ModelGovernance component={component} session={session} runtime={runtime} /></TabsContent>}
            {component.type === 'ModelLoader' && <TabsContent value="bim"><ModelBim component={component} session={session} runtime={runtime} /></TabsContent>}
        </Tabs>
    </div>;
}
export { SceneInspector } from './scene/Inspector.js';
