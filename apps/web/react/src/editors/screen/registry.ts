import type { ScreenComponent } from '@w3d/screen-core';
import { isCustomComponent } from './custom/identity';
import { createScreenComponent } from './componentFactory';
import { option as barOption } from './components/Charts/Bars/BarCommon/defaults';
import { option as crossrangeOption } from './components/Charts/Bars/BarCrossrange/defaults';
import { option as stackedOption } from './components/Charts/Bars/BarStacked/defaults';
import { basicRenderers } from './basics';
import { lineCommon, lineGradientSingle, pieCommon, scatterCommon, bubbleCommon, radar, funnel, dial, treeMap } from './charts/families/defaults';
import type { ScreenRendererDefinition } from './types';
import { analysisRenderers } from './charts/analysis/renderers';
import { hybridRenderers } from './charts/hybrids';
import { layoutRenderers } from './layout';
import { controlRenderers } from './controls';
import { monitorRenderers } from './monitor';
import { tableRenderers } from './tables';
import { standardRenderers } from './charts/standard';
import { depthRenderers } from './charts/depth';
import { decorRenderers } from './decorations';
import { indicatorRenderers } from './indicators';
import { option as sceneOption, attr as sceneAttr } from './components/Webgl/Editors/W3DEditor/defaults';
import { option as toolbarOption, createDefaults as toolbarDefaults } from './components/Webgl/Controls/SceneToolbar/defaults';
import { option as productionOption, createDefaults as productionDefaults } from './components/Informations/Mores/ProductionFlowController/defaults';
import { option as buildingOption, createDefaults as buildingDefaults } from './components/Webgl/Controls/BuildingFloorSelector/defaults';
import { option as layersOption, createDefaults as layersDefaults } from './components/Webgl/Controls/SceneLayerControl/defaults';
import { option as viewsOption, createDefaults as viewsDefaults } from './components/Webgl/Controls/SceneViewNavigator/defaults';
import { option as feedOption, createDefaults as feedDefaults } from './components/Informations/Mores/SceneViewPanel/defaults';
import { option as timeOption, createDefaults as timeDefaults } from './components/Webgl/Controls/SceneTimeController/defaults';
import { option as legendOption, createDefaults as legendDefaults } from './components/Webgl/Controls/SceneLegend/defaults';
import { option as regionOption, createDefaults as regionDefaults } from './components/Charts/Maps/MapBase/defaults';
import { option as amapOption, createDefaults as amapDefaults } from './components/Charts/Maps/MapAmap/defaults';
import { option as wordCloudOption, createDefaults as wordCloudDefaults } from './components/Informations/Mores/WordCloud/defaults';
import { option as indicatorCardOption, createDefaults as indicatorCardDefaults } from './components/Informations/Mores/IndicatorCard/defaults';
import { option as processDiagramOption, createDefaults as processDiagramDefaults } from './components/Informations/Mores/ProcessDiagram/defaults';
import { option as floorPlanOption, createDefaults as floorPlanDefaults } from './components/Webgl/Controls/FloorPlanView/defaults';
import { option as svgMapOption, createDefaults as svgMapDefaults } from './components/Charts/Maps/SvgMap3D/defaults';
import { option as geofenceOption, createDefaults as geofenceDefaults } from './components/Webgl/Controls/GeofencePanel/defaults';
import { option as distributorOption, createDefaults as distributorDefaults } from './components/Informations/Mores/DataSourceNew/defaults';
import { option as earthOption, createDefaults as earthDefaults } from './components/Decorates/Three/ThreeEarth01/defaults';

import { option as customOption, createDefaults as customDefaults } from './components/CustomComponents/Custom/CustomComponentRenderer/defaults';
import { loadScreenComponent } from './load-component';

const BarCommonRenderer = loadScreenComponent(() => import('./components/Charts/Bars/BarCommon/renderer'), 'BarCommonRenderer');
const BarCommonInspector = loadScreenComponent(() => import('./components/Charts/Bars/BarCommon/inspector'), 'BarCommonInspector');
const EmbeddedSceneRenderer = loadScreenComponent(() => import('./components/Webgl/Editors/W3DEditor/renderer'), 'EmbeddedSceneRenderer');
const EmbeddedSceneInspector = loadScreenComponent(() => import('./components/Webgl/Editors/W3DEditor/inspector'), 'EmbeddedSceneInspector');
const SceneToolbarRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/SceneToolbar/renderer'), 'SceneToolbarRenderer');
const SceneToolbarInspector = loadScreenComponent(() => import('./components/Webgl/Controls/SceneToolbar/inspector'), 'SceneToolbarInspector');
const ProductionFlowRenderer = loadScreenComponent(() => import('./components/Informations/Mores/ProductionFlowController/renderer'), 'ProductionFlowRenderer');
const ProductionFlowInspector = loadScreenComponent(() => import('./components/Informations/Mores/ProductionFlowController/inspector'), 'ProductionFlowInspector');
const BuildingFloorSelectorRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/BuildingFloorSelector/renderer'), 'BuildingFloorSelectorRenderer');
const BuildingFloorSelectorInspector = loadScreenComponent(() => import('./components/Webgl/Controls/BuildingFloorSelector/inspector'), 'BuildingFloorSelectorInspector');
const SceneLayerControlRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/SceneLayerControl/renderer'), 'SceneLayerControlRenderer');
const SceneLayerControlInspector = loadScreenComponent(() => import('./components/Webgl/Controls/SceneLayerControl/inspector'), 'SceneLayerControlInspector');
const SceneViewNavigatorRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/SceneViewNavigator/renderer'), 'SceneViewNavigatorRenderer');
const SceneViewNavigatorInspector = loadScreenComponent(() => import('./components/Webgl/Controls/SceneViewNavigator/inspector'), 'SceneViewNavigatorInspector');
const SceneViewPanelRenderer = loadScreenComponent(() => import('./components/Informations/Mores/SceneViewPanel/renderer'), 'SceneViewPanelRenderer');
const SceneViewPanelInspector = loadScreenComponent(() => import('./components/Informations/Mores/SceneViewPanel/inspector'), 'SceneViewPanelInspector');
const SceneTimeControllerRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/SceneTimeController/renderer'), 'SceneTimeControllerRenderer');
const SceneTimeControllerInspector = loadScreenComponent(() => import('./components/Webgl/Controls/SceneTimeController/inspector'), 'SceneTimeControllerInspector');
const SceneLegendRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/SceneLegend/renderer'), 'SceneLegendRenderer');
const SceneLegendInspector = loadScreenComponent(() => import('./components/Webgl/Controls/SceneLegend/inspector'), 'SceneLegendInspector');
const MapBaseRenderer = loadScreenComponent(() => import('./components/Charts/Maps/MapBase/renderer'), 'MapBaseRenderer');
const MapBaseInspector = loadScreenComponent(() => import('./components/Charts/Maps/MapBase/inspector'), 'MapBaseInspector');
const MapAmapRenderer = loadScreenComponent(() => import('./components/Charts/Maps/MapAmap/renderer'), 'MapAmapRenderer');
const MapAmapInspector = loadScreenComponent(() => import('./components/Charts/Maps/MapAmap/inspector'), 'MapAmapInspector');
const WordCloudRenderer = loadScreenComponent(() => import('./components/Informations/Mores/WordCloud/renderer'), 'WordCloudRenderer');
const WordCloudInspector = loadScreenComponent(() => import('./components/Informations/Mores/WordCloud/inspector'), 'WordCloudInspector');
const IndicatorCardRenderer = loadScreenComponent(() => import('./components/Informations/Mores/IndicatorCard/renderer'), 'IndicatorCardRenderer');
const IndicatorCardInspector = loadScreenComponent(() => import('./components/Informations/Mores/IndicatorCard/inspector'), 'IndicatorCardInspector');
const ProcessDiagramRenderer = loadScreenComponent(() => import('./components/Informations/Mores/ProcessDiagram/renderer'), 'ProcessDiagramRenderer');
const ProcessDiagramInspector = loadScreenComponent(() => import('./components/Informations/Mores/ProcessDiagram/inspector'), 'ProcessDiagramInspector');
const FloorPlanViewRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/FloorPlanView/renderer'), 'FloorPlanViewRenderer');
const FloorPlanViewInspector = loadScreenComponent(() => import('./components/Webgl/Controls/FloorPlanView/inspector'), 'FloorPlanViewInspector');
const GeofencePanelRenderer = loadScreenComponent(() => import('./components/Webgl/Controls/GeofencePanel/renderer'), 'GeofencePanelRenderer');
const SvgMap3DRenderer = loadScreenComponent(() => import('./components/Charts/Maps/SvgMap3D/renderer'), 'SvgMap3DRenderer');
const SvgMap3DInspector = loadScreenComponent(() => import('./components/Charts/Maps/SvgMap3D/inspector'), 'SvgMap3DInspector');
const GeofencePanelInspector = loadScreenComponent(() => import('./components/Webgl/Controls/GeofencePanel/inspector'), 'GeofencePanelInspector');
const DataSourceRenderer = loadScreenComponent(() => import('./components/Informations/Mores/DataSourceNew/renderer'), 'DataSourceRenderer');
const DataSourceInspector = loadScreenComponent(() => import('./components/Informations/Mores/DataSourceNew/inspector'), 'DataSourceInspector');
const ThreeEarthRenderer = loadScreenComponent(() => import('./components/Decorates/Three/ThreeEarth01/renderer'), 'ThreeEarthRenderer');
const ThreeEarthInspector = loadScreenComponent(() => import('./components/Decorates/Three/ThreeEarth01/inspector'), 'ThreeEarthInspector');
const CustomComponentRenderer = loadScreenComponent(() => import('./components/CustomComponents/Custom/CustomComponentRenderer/renderer'), 'CustomComponentRenderer');
const CustomComponentInspector = loadScreenComponent(() => import('./components/CustomComponents/Custom/CustomComponentRenderer/inspector'), 'CustomComponentInspector');

const definitions = {
    CustomComponentRenderer: { Renderer: CustomComponentRenderer, Inspector: CustomComponentInspector, option: customOption, createDefaults: customDefaults, hasNativeInteraction: true },
    ThreeEarth01: { Renderer: ThreeEarthRenderer, Inspector: ThreeEarthInspector, option: earthOption, createDefaults: earthDefaults, hasNativeInteraction: true },
    DataSourceNew: { Renderer: DataSourceRenderer, Inspector: DataSourceInspector, option: distributorOption, createDefaults: distributorDefaults },
    GeofencePanel: { Renderer: GeofencePanelRenderer, Inspector: GeofencePanelInspector, option: geofenceOption, createDefaults: geofenceDefaults, hasNativeInteraction: true },
    SvgMap3D: { Renderer: SvgMap3DRenderer, Inspector: SvgMap3DInspector, option: svgMapOption, createDefaults: svgMapDefaults, hasNativeInteraction: true },
    FloorPlanView: { Renderer: FloorPlanViewRenderer, Inspector: FloorPlanViewInspector, option: floorPlanOption, createDefaults: floorPlanDefaults, hasNativeInteraction: true },
    ProcessDiagram: { Renderer: ProcessDiagramRenderer, Inspector: ProcessDiagramInspector, option: processDiagramOption, createDefaults: processDiagramDefaults, hasNativeInteraction: true },
    IndicatorCard: { Renderer: IndicatorCardRenderer, Inspector: IndicatorCardInspector, option: indicatorCardOption, createDefaults: indicatorCardDefaults },
    WordCloud: { Renderer: WordCloudRenderer, Inspector: WordCloudInspector, option: wordCloudOption, createDefaults: wordCloudDefaults, hasNativeInteraction: true },
    MapAmap: { Renderer: MapAmapRenderer, Inspector: MapAmapInspector, option: amapOption, createDefaults: amapDefaults, hasNativeInteraction: true },
    MapBase: { Renderer: MapBaseRenderer, Inspector: MapBaseInspector, option: regionOption, createDefaults: regionDefaults, hasNativeInteraction: true },
    SceneLegend: { Renderer: SceneLegendRenderer, Inspector: SceneLegendInspector, option: legendOption, createDefaults: legendDefaults, hasNativeInteraction: true },
    SceneTimeController: { Renderer: SceneTimeControllerRenderer, Inspector: SceneTimeControllerInspector, option: timeOption, createDefaults: timeDefaults, hasNativeInteraction: true },
    SceneViewPanel: { Renderer: SceneViewPanelRenderer, Inspector: SceneViewPanelInspector, option: feedOption, createDefaults: feedDefaults, hasNativeInteraction: true },
    BuildingFloorSelector: { Renderer: BuildingFloorSelectorRenderer, Inspector: BuildingFloorSelectorInspector, option: buildingOption, createDefaults: buildingDefaults, hasNativeInteraction: true },
    SceneLayerControl: { Renderer: SceneLayerControlRenderer, Inspector: SceneLayerControlInspector, option: layersOption, createDefaults: layersDefaults, hasNativeInteraction: true },
    SceneViewNavigator: { Renderer: SceneViewNavigatorRenderer, Inspector: SceneViewNavigatorInspector, option: viewsOption, createDefaults: viewsDefaults, hasNativeInteraction: true },
    ProductionFlowController: { Renderer: ProductionFlowRenderer, Inspector: ProductionFlowInspector, option: productionOption, createDefaults: productionDefaults, hasNativeInteraction: true },
    SceneToolbar: { Renderer: SceneToolbarRenderer, Inspector: SceneToolbarInspector, option: toolbarOption, createDefaults: toolbarDefaults, hasNativeInteraction: true },
    W3DEditor: { Renderer: EmbeddedSceneRenderer, Inspector: EmbeddedSceneInspector, option: sceneOption, attr: sceneAttr, hasNativeInteraction: true },
    BarCommon: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: barOption },
    BarCrossrange: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: crossrangeOption },
    BarStacked: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: stackedOption },
    LineCommon: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: lineCommon, hasNativeInteraction: true },
    LineGradientSingle: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: lineGradientSingle },
    PieCommon: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: pieCommon },
    ScatterCommon: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: scatterCommon },
    BubbleCommon: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: bubbleCommon },
    Radar: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: radar },
    Funnel: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: funnel },
    Dial: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: dial },
    TreeMap: { Renderer: BarCommonRenderer, Inspector: BarCommonInspector, option: treeMap },
    ...basicRenderers,
    ...analysisRenderers,
    ...hybridRenderers,
    ...layoutRenderers,
    ...controlRenderers,
    ...monitorRenderers,
    ...tableRenderers,
    ...standardRenderers,
    ...depthRenderers,
    ...decorRenderers,
    ...indicatorRenderers,
};
export type RegisteredScreenKey = keyof typeof definitions;
export const screenRenderers: Record<RegisteredScreenKey, ScreenRendererDefinition> = definitions;
export function screenRenderer(key?: string) {
    if (isCustomComponent(key)) return screenRenderers.CustomComponentRenderer;
    return key && Object.hasOwn(screenRenderers, key) ? screenRenderers[key as RegisteredScreenKey] : undefined;
}
export function screenInspector(key?: string) {
    return screenRenderer(key)?.Inspector;
}
export function createRegisteredComponent(key: RegisteredScreenKey, id: string): ScreenComponent {
    return createScreenComponent(key, id, screenRenderers[key]);
}
