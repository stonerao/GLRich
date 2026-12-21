import { useCallback, useRef } from 'react';
import { graphic } from 'echarts/core';
import type { DataRecord } from '@w3d/screen-core';
import { EChartsView, type ChartEvents, type ChartInstance } from '../../../runtime/EChartsView';
import { svgTextBounds } from '../dial/svg';
import { layoutLineLabels, type LabelBounds } from './layout';

type ChartText = InstanceType<typeof graphic.Text>;
type ChartElement = ReturnType<InstanceType<typeof graphic.Group>['children']>[number];
interface AppliedOffset { base: number[] | undefined; offset: number[]; x: number; y: number; hidden: boolean }
interface LineChartView {
    getModel(): { eachSeriesByType(type: string, visit: (series: { get(name: string): unknown; coordinateSystem?: { getArea?(): LabelBounds } }) => void): void } | undefined;
    getViewOfSeriesModel(series: object): { group: InstanceType<typeof graphic.Group> } | undefined;
}

function fitLineLabels(chart: ChartInstance, applied: WeakMap<ChartText, AppliedOffset>, metrics: WeakMap<ChartText, LabelBounds>) {
    const svg = svgTextBounds(chart), labels: { text: ChartText; host: ChartElement; bounds: LabelBounds; fixed: boolean; area?: LabelBounds; previous?: AppliedOffset }[] = [];
    const excluded = new Set<number>();
    const view = chart as unknown as LineChartView;
    view.getModel()?.eachSeriesByType('line', series => {
        const layout = series.get('labelLayout');
        const fixed = typeof layout === 'function' || Boolean(layout && typeof layout === 'object' && Object.keys(layout).length);
        const area = series.coordinateSystem?.getArea?.();
        view.getViewOfSeriesModel(series)?.group.traverse(host => {
            if (host.ignore) return true;
            const text = host.getTextContent();
            if (!(text instanceof graphic.Text)) return;
            const old = applied.get(text), previous = old && host.textConfig?.offset === old.offset ? old : undefined;
            if (text.ignore && !previous?.hidden || text.invisible) return;
            const transform = text.getComputedTransform(), rect = text.getBoundingRect().clone();
            if (transform) rect.applyTransform(transform);
            const spans = text.childrenRef();
            spans.forEach(span => excluded.add(span.id));
            const ink = spans.map(span => svg.get(span.id)).filter((box): box is LabelBounds => box !== undefined);
            if (ink.length) metrics.set(text, {
                x: Math.min(0, ...ink.map(box => box.x - rect.x)),
                y: Math.min(0, ...ink.map(box => box.y - rect.y)),
                width: Math.max(0, ...ink.map(box => box.x + box.width - rect.x - rect.width)),
                height: Math.max(0, ...ink.map(box => box.y + box.height - rect.y - rect.height))
            });
            const outset = metrics.get(text) || { x: 0, y: 0, width: 0, height: 0 };
            labels.push({ text, host, fixed, area, previous, bounds: {
                x: rect.x + outset.x - (previous?.x ?? 0), y: rect.y + outset.y - (previous?.y ?? 0),
                width: rect.width + outset.width - outset.x, height: rect.height + outset.height - outset.y
            } });
        });
    });
    const obstacles = chart.getZr().storage.getDisplayList().filter(element => element.type === 'tspan' && !element.invisible && !excluded.has(element.id)).map(element => {
        const ink = svg.get(element.id);
        if (ink) return ink;
        const transform = element.getComputedTransform(), rect = element.getBoundingRect().clone();
        if (transform) rect.applyTransform(transform);
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    const placements = layoutLineLabels(labels, obstacles, { width: chart.getWidth(), height: chart.getHeight() });
    let changed = false;
    labels.forEach(({ text, host, fixed, previous }, index) => {
        if (fixed) return;
        const next = placements[index];
        if (Math.abs(next.x - (previous?.x ?? 0)) > .01 || Math.abs(next.y - (previous?.y ?? 0)) > .01 || text.ignore !== !next.visible) {
            const base = previous ? previous.base : host.textConfig?.offset;
            let x = next.x, y = next.y;
            const matrix = host.textConfig?.local ? host.getComputedTransform() : null;
            if (matrix) {
                const determinant = matrix[0] * matrix[3] - matrix[1] * matrix[2];
                if (!determinant) return;
                x = (matrix[3] * next.x - matrix[2] * next.y) / determinant;
                y = (matrix[0] * next.y - matrix[1] * next.x) / determinant;
            }
            const offset = [(base?.[0] ?? 0) + x, (base?.[1] ?? 0) + y];
            // 只调整图形标签偏移，数据点和作者配置保持原值。
            host.setTextConfig({ offset }); host.updateInnerText(true); text.attr({ ignore: !next.visible });
            applied.set(text, { base, offset, x: next.x, y: next.y, hidden: !next.visible });
            changed = true;
        }
    });
    return changed;
}

export function GradientViewport(props: { option: DataRecord; theme: DataRecord; renderer: 'canvas' | 'svg'; label: string; empty: boolean; events?: ChartEvents; interactionKey?: string }) {
    const release = useRef<(() => void) | undefined>(undefined);
    const onChart = useCallback((chart: ChartInstance | null) => {
        release.current?.(); release.current = undefined;
        if (!chart) return;
        const zr = chart.getZr(), applied = new WeakMap<ChartText, AppliedOffset>(), metrics = new WeakMap<ChartText, LabelBounds>();
        let fitting = false;
        const rendered = () => {
            if (fitting) return;
            fitting = true;
            try { if (fitLineLabels(chart, applied, metrics)) zr.refreshImmediately(); }
            finally { fitting = false; }
        };
        zr.on('rendered', rendered);
        release.current = () => zr.off('rendered', rendered);
    }, []);
    return <EChartsView {...props} onChart={onChart} />;
}
