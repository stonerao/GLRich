import type { ScreenRendererDefinition } from '../../types';
import * as Area25D from '../../components/Charts/Lines/Area25D/defaults';
import * as Bar25D from '../../components/Charts/Bars/Bar25D/defaults';
import * as Bar3D from '../../components/Charts/Bars/Bar3D/defaults';
import * as Mixed25D from '../../components/Charts/Bars/Mixed25D/defaults';
import * as Pie25D from '../../components/Charts/Pies/Pie25D/defaults';
import * as Surface3D from '../../components/Charts/Mores/Surface3D/defaults';
import * as TriangleBar from '../../components/Charts/Bars/TriangleBar/defaults';
import { loadScreenComponent } from '../../load-component';

const ChartRenderer = loadScreenComponent(() => import('../Renderer'), 'ChartRenderer');
const ChartInspector = loadScreenComponent(() => import('../StyleEditor'), 'ChartInspector');

export const depthRenderers = {
    Area25D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Area25D, hasNativeInteraction: true },
    Bar25D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Bar25D, hasNativeInteraction: true },
    Bar3D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Bar3D, hasNativeInteraction: true },
    Mixed25D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Mixed25D, hasNativeInteraction: true },
    Pie25D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Pie25D, hasNativeInteraction: true },
    Surface3D: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Surface3D, hasNativeInteraction: true },
    TriangleBar: { Renderer: ChartRenderer, Inspector: ChartInspector, ...TriangleBar, hasNativeInteraction: true }
} satisfies Record<string, ScreenRendererDefinition>;
