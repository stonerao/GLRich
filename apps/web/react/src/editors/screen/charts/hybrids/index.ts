import { option as Graph } from '../../components/Charts/Mores/Graph/defaults';
import { option as Heatmap } from '../../components/Charts/Mores/Heatmap/defaults';
import { option as Sankey } from '../../components/Charts/Mores/Sankey/defaults';
import { option as BarLine } from '../../components/Charts/Bars/BarLine/defaults';
import { hybridChartDefaults } from './defaults';
import { loadScreenComponent } from '../../load-component';

const ChartRenderer = loadScreenComponent(() => import('../Renderer'), 'ChartRenderer');
const ChartInspector = loadScreenComponent(() => import('../StyleEditor'), 'ChartInspector');

const definition = (option: object) => ({ ...hybridChartDefaults(option), Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true });
export const hybridRenderers = { Graph: definition(Graph), Heatmap: definition(Heatmap), Sankey: definition(Sankey), BarLine: definition(BarLine) };
