import type { ScreenRendererDefinition } from '../../types';
import * as BarComparative from '../../components/Charts/Bars/BarComparative/defaults';
import * as CapsuleChart from '../../components/Charts/Bars/CapsuleChart/defaults';
import * as Waterfall from '../../components/Charts/Bars/Waterfall/defaults';
import * as ScatterLogarithmicRegression from '../../components/Charts/Scatters/ScatterLogarithmicRegression/defaults';
import * as PieCircle from '../../components/Charts/Pies/PieCircle/defaults';
import * as RingGroup from '../../components/Charts/Pies/RingGroup/defaults';
import * as Process from '../../components/Charts/Mores/Process/defaults';
import * as WaterPolo from '../../components/Charts/Mores/WaterPolo/defaults';
import * as DynamicWordCloud from '../../components/Charts/Mores/DynamicWordCloud/defaults';
import * as KLine from '../../components/Charts/Mores/KLine/defaults';
import { loadScreenComponent } from '../../load-component';

const ChartRenderer = loadScreenComponent(() => import('../Renderer'), 'ChartRenderer');
const ChartInspector = loadScreenComponent(() => import('../StyleEditor'), 'ChartInspector');

export const standardRenderers = {
    BarComparative: { Renderer: ChartRenderer, Inspector: ChartInspector, ...BarComparative, hasNativeInteraction: true },
    CapsuleChart: { Renderer: ChartRenderer, Inspector: ChartInspector, ...CapsuleChart, hasNativeInteraction: true },
    Waterfall: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Waterfall, hasNativeInteraction: true },
    ScatterLogarithmicRegression: { Renderer: ChartRenderer, Inspector: ChartInspector, ...ScatterLogarithmicRegression, hasNativeInteraction: true },
    PieCircle: { Renderer: ChartRenderer, Inspector: ChartInspector, ...PieCircle, hasNativeInteraction: true },
    RingGroup: { Renderer: ChartRenderer, Inspector: ChartInspector, ...RingGroup, hasNativeInteraction: true },
    Process: { Renderer: ChartRenderer, Inspector: ChartInspector, ...Process, hasNativeInteraction: true },
    WaterPolo: { Renderer: ChartRenderer, Inspector: ChartInspector, ...WaterPolo, hasNativeInteraction: true },
    DynamicWordCloud: { Renderer: ChartRenderer, Inspector: ChartInspector, ...DynamicWordCloud, hasNativeInteraction: true },
    KLine: { Renderer: ChartRenderer, Inspector: ChartInspector, ...KLine, hasNativeInteraction: true }
} satisfies Record<string, ScreenRendererDefinition>;
