import { option as BoxPlot } from '../../components/Charts/Analysis/BoxPlot/defaults';
import { option as BulletChart } from '../../components/Charts/Analysis/BulletChart/defaults';
import { option as CalendarHeatmap } from '../../components/Charts/Analysis/CalendarHeatmap/defaults';
import { option as CohortMatrix } from '../../components/Charts/Analysis/CohortMatrix/defaults';
import { option as ContributionTree } from '../../components/Charts/Analysis/ContributionTree/defaults';
import { option as GanttChart } from '../../components/Charts/Analysis/GanttChart/defaults';
import { option as Histogram } from '../../components/Charts/Analysis/Histogram/defaults';
import { option as ParallelCoordinates } from '../../components/Charts/Analysis/ParallelCoordinates/defaults';
import { option as RangeBandChart } from '../../components/Charts/Analysis/RangeBandChart/defaults';
import { option as StateTimeline } from '../../components/Charts/Analysis/StateTimeline/defaults';
import { option as Sunburst } from '../../components/Charts/Analysis/Sunburst/defaults';
import { option as PivotTable } from '../../components/Tables/Analysis/PivotTable/defaults';
import { loadScreenComponent } from '../../load-component';

const ChartRenderer = loadScreenComponent(() => import('../Renderer'), 'ChartRenderer');
const ChartInspector = loadScreenComponent(() => import('../StyleEditor'), 'ChartInspector');

export const analysisRenderers = {
    BoxPlot: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...BoxPlot }, attr: {"w":480,"h":320} },
    BulletChart: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...BulletChart }, attr: {"w":480,"h":240} },
    CalendarHeatmap: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...CalendarHeatmap }, attr: {"w":700,"h":260} },
    CohortMatrix: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...CohortMatrix }, attr: {"w":600,"h":340} },
    ContributionTree: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...ContributionTree }, attr: {"w":720,"h":400} },
    GanttChart: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...GanttChart }, attr: {"w":640,"h":420} },
    Histogram: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...Histogram }, attr: {"w":480,"h":300} },
    ParallelCoordinates: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...ParallelCoordinates }, attr: {"w":640,"h":340} },
    RangeBandChart: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...RangeBandChart }, attr: {"w":560,"h":320} },
    StateTimeline: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...StateTimeline }, attr: {"w":640,"h":340} },
    Sunburst: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...Sunburst }, attr: {"w":420,"h":380} },
    PivotTable: { Renderer: ChartRenderer, Inspector: ChartInspector, hasNativeInteraction: true, option: { ...PivotTable }, attr: {"w":720,"h":420} }
};
