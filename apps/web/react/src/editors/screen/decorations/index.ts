import { decorDefaults } from './defaults';
import type { ScreenRendererDefinition } from '../types';
import { loadScreenComponent } from '../load-component';

const DecorRenderer = loadScreenComponent(() => import('./Renderer'), 'DecorRenderer');
const FullScreenRenderer = loadScreenComponent(() => import('./FullScreen'), 'FullScreenRenderer');
const DecorInspector = loadScreenComponent(() => import('./Inspector'), 'DecorInspector');

export const decorRenderers = {
    BorderCommon: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.BorderCommon
    },
    Decorates01: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates01
    },
    Decorates02: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates02
    },
    Decorates03: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates03
    },
    Decorates04: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates04
    },
    Decorates05: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates05
    },
    Decorates06: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.Decorates06
    },
    CirclePoint: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.CirclePoint
    },
    PipelineH: { Renderer: DecorRenderer, Inspector: DecorInspector, ...decorDefaults.PipelineH },
    PipelineV: { Renderer: DecorRenderer, Inspector: DecorInspector, ...decorDefaults.PipelineV },
    FlowChartLine: {
        Renderer: DecorRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.FlowChartLine
    },
    FullScreen: {
        Renderer: FullScreenRenderer,
        Inspector: DecorInspector,
        ...decorDefaults.FullScreen,
        hasNativeInteraction: true
    }
} satisfies Record<string, ScreenRendererDefinition>;
