import type { ScreenRendererDefinition } from '../types';
import { monitorDefaults } from './defaults';
import { option as videoOption, createDefaults as videoDefaults } from '../components/Informations/Mores/VideoWall/defaults';
import { option as cameraOption, createDefaults as cameraDefaults } from '../components/Informations/Mores/CameraBrowser/defaults';
import { option as taskOption, createDefaults as taskDefaults } from '../components/Informations/Mores/TaskWorkbench/defaults';
import { option as actionOption, createDefaults as actionDefaults } from '../components/Informations/Mores/BusinessActionPanel/defaults';
import { loadScreenComponent } from '../load-component';

const EntityTreeRenderer = loadScreenComponent(() => import('./EntityTree'), 'EntityTreeRenderer');
const StatusMatrixRenderer = loadScreenComponent(() => import('./StatusMatrix'), 'StatusMatrixRenderer');
const EventFeedRenderer = loadScreenComponent(() => import('./EventFeed'), 'EventFeedRenderer');
const StatusIndicatorRenderer = loadScreenComponent(() => import('./StatusIndicator'), 'StatusIndicatorRenderer');
const MonitorInspector = loadScreenComponent(() => import('./Inspector'), 'MonitorInspector');
const VideoWallRenderer = loadScreenComponent(() => import('./video/Renderer'), 'VideoWallRenderer');
const VideoWallInspector = loadScreenComponent(() => import('./video/Inspector'), 'VideoWallInspector');
const CameraBrowserRenderer = loadScreenComponent(() => import('./camera/Renderer'), 'CameraBrowserRenderer');
const CameraBrowserInspector = loadScreenComponent(() => import('./camera/Inspector'), 'CameraBrowserInspector');
const TaskWorkbenchRenderer = loadScreenComponent(() => import('../industrial/business/Renderer'), 'TaskWorkbenchRenderer');
const BusinessActionPanelRenderer = loadScreenComponent(() => import('../industrial/business/Renderer'), 'BusinessActionPanelRenderer');
const IndustrialPanelInspector = loadScreenComponent(() => import('../industrial/business/Inspector'), 'IndustrialPanelInspector');

const definition = (key: keyof typeof monitorDefaults, Renderer: ScreenRendererDefinition['Renderer']): ScreenRendererDefinition => ({ ...monitorDefaults[key], Renderer, Inspector: MonitorInspector, hasNativeInteraction: true });
export const monitorRenderers = { EntityTree: definition('EntityTree', EntityTreeRenderer), StatusMatrix: definition('StatusMatrix', StatusMatrixRenderer), EventFeed: definition('EventFeed', EventFeedRenderer), StatusIndicator: definition('StatusIndicator', StatusIndicatorRenderer), VideoWall: { Renderer: VideoWallRenderer, Inspector: VideoWallInspector, option: videoOption, createDefaults: videoDefaults, hasNativeInteraction: true }, CameraBrowser: { Renderer: CameraBrowserRenderer, Inspector: CameraBrowserInspector, option: cameraOption, createDefaults: cameraDefaults, hasNativeInteraction: true }, TaskWorkbench: { Renderer: TaskWorkbenchRenderer, Inspector: IndustrialPanelInspector, option: taskOption, createDefaults: taskDefaults, hasNativeInteraction: true }, BusinessActionPanel: { Renderer: BusinessActionPanelRenderer, Inspector: IndustrialPanelInspector, option: actionOption, createDefaults: actionDefaults, hasNativeInteraction: true } };
