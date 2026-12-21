import type { ScreenRendererDefinition } from '../types';
import { indicatorDefaults } from './defaults';
import { loadScreenComponent } from '../load-component';

const IndicatorInspector = loadScreenComponent(() => import('./Inspector'), 'IndicatorInspector');
const NumberRenderer = loadScreenComponent(() => import('./number/Renderer'), 'NumberRenderer');
const FlipperRenderer = loadScreenComponent(() => import('./flipper/Renderer'), 'FlipperRenderer');
const RadarRenderer = loadScreenComponent(() => import('./radar/Renderer'), 'RadarRenderer');
const IconRenderer = loadScreenComponent(() => import('../icons/Renderer'), 'IconRenderer');

export const indicatorRenderers = {
    Number: {
        Renderer: NumberRenderer,
        Inspector: IndicatorInspector,
        ...indicatorDefaults.Number
    },
    FlipperNumber: {
        Renderer: FlipperRenderer,
        Inspector: IndicatorInspector,
        ...indicatorDefaults.FlipperNumber
    },
    RadarCoordinate: {
        Renderer: RadarRenderer,
        Inspector: IndicatorInspector,
        ...indicatorDefaults.RadarCoordinate
    },
    Icon: { Renderer: IconRenderer, Inspector: IndicatorInspector, ...indicatorDefaults.Icon }
} satisfies Record<string, ScreenRendererDefinition>;
