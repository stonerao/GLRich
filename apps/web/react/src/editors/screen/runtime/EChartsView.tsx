import { lazy, Suspense, type ComponentProps } from 'react';
import { RenderLoading } from './health';
import './echarts-view.css';

export type { ChartEvents, ChartInstance } from './echarts/View';

const ChartView = lazy(() => import('./echarts/View').then(module => ({ default: module.ChartView })));

export function EChartsView(props: ComponentProps<typeof ChartView>) {
    return <Suspense fallback={<div className="screen-chart-frame" data-chart-state="loading"><RenderLoading label="加载图表" /></div>}>
        <ChartView {...props} />
    </Suspense>;
}
