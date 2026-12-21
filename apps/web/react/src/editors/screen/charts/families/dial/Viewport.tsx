import { useCallback, useRef } from 'react';
import { graphic } from 'echarts/core';
import type { DataRecord } from '@w3d/screen-core';
import { EChartsView, type ChartEvents, type ChartInstance } from '../../../runtime/EChartsView';
import { layoutGaugeText, type GaugeSpace, type TextBounds, type TextPlacement } from './layout';
import { svgTextBounds } from './svg';

type ChartText = InstanceType<typeof graphic.Text>;
type ChartElement = ReturnType<InstanceType<typeof graphic.Group>['children']>[number];
type RadialElement = ChartElement & { shape: { cx: number; cy: number; r: number } };
type Offset = { x: number; y: number };
type TextOutset = { left: number; top: number; right: number; bottom: number };
interface GaugeChartView {
    getModel(): { eachSeriesByType(type: string, visit: (series: object) => void): void } | undefined;
    getViewOfSeriesModel(series: object): { group: InstanceType<typeof graphic.Group> } | undefined;
}

function gaugeSpace(group: InstanceType<typeof graphic.Group>): GaugeSpace | undefined {
    const ring = group.children().find((element): element is RadialElement => {
        const shape = (element as unknown as Partial<RadialElement>).shape;
        return typeof shape?.cx === 'number' && typeof shape.cy === 'number' && typeof shape.r === 'number';
    });
    const lines = group.children().filter((element): element is InstanceType<typeof graphic.Line> => element instanceof graphic.Line);
    if (!ring || !lines.length) return undefined;
    const point = (element: ChartElement, x: number, y: number) => {
        const matrix = element.getComputedTransform();
        return matrix ? { x: matrix[0] * x + matrix[2] * y + matrix[4], y: matrix[1] * x + matrix[3] * y + matrix[5] } : { x, y };
    };
    const center = point(ring, ring.shape.cx, ring.shape.cy), outer = point(ring, ring.shape.cx + ring.shape.r, ring.shape.cy);
    const innerRadius = Math.min(...lines.flatMap(line => {
        const start = point(line, line.shape.x1, line.shape.y1), end = point(line, line.shape.x2, line.shape.y2);
        return [start, end].map(value => Math.hypot(value.x - center.x, value.y - center.y) - Number(line.style.lineWidth ?? 1) / 2);
    }));
    return { center, innerRadius, outerRadius: Math.hypot(outer.x - center.x, outer.y - center.y), lines: lines.map(line => {
        const rect = line.getBoundingRect().clone(), transform = line.getComputedTransform();
        if (transform) rect.applyTransform(transform);
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }) };
}

function fitGaugeText(chart: ChartInstance, applied: WeakMap<ChartText, Offset>, metrics: WeakMap<ChartText, TextOutset>): boolean {
    let changed = false;
    const svg = svgTextBounds(chart);
    const bounds = (text: ChartText): TextBounds => {
        const rect = text.getBoundingRect().clone(), transform = text.getComputedTransform();
        if (transform) rect.applyTransform(transform);
        const spans = text.childrenRef().map(child => svg.get(child.id)).filter((span): span is TextBounds => span !== undefined);
        if (spans.length) {
            metrics.set(text, {
                left: Math.min(...spans.map(span => span.x)) - rect.x,
                top: Math.min(...spans.map(span => span.y)) - rect.y,
                right: Math.max(...spans.map(span => span.x + span.width)) - rect.x - rect.width,
                bottom: Math.max(...spans.map(span => span.y + span.height)) - rect.y - rect.height
            });
        }
        const offset = applied.get(text);
        const outset = metrics.get(text) || { left: 0, top: 0, right: 0, bottom: 0 };
        return { x: rect.x + outset.left - (offset?.x ?? 0), y: rect.y + outset.top - (offset?.y ?? 0), width: rect.width + outset.right - outset.left, height: rect.height + outset.bottom - outset.top };
    };
    const place = (text: ChartText, next: TextPlacement) => {
        const before = applied.get(text) || { x: 0, y: 0 };
        if (Math.abs(before.x - next.x) > .01 || Math.abs(before.y - next.y) > .01) {
            text.attr({ x: text.x - before.x + next.x, y: text.y - before.y + next.y });
            applied.set(text, { x: next.x, y: next.y }); changed = true;
        }
        if (text.ignore !== !next.visible) { text.attr({ ignore: !next.visible }); changed = true; }
    };
    const view = chart as unknown as GaugeChartView;
    view.getModel()?.eachSeriesByType('gauge', series => {
        const group = view.getViewOfSeriesModel(series)?.group;
        if (!group) return;
        const ticks = group.children().filter((element): element is ChartText => element instanceof graphic.Text), details: ChartText[] = [];
        group.traverse(element => { if (element instanceof graphic.Text && !ticks.includes(element)) details.push(element); });
        const layout = layoutGaugeText(ticks.map(bounds), details.map(bounds), { width: chart.getWidth(), height: chart.getHeight() }, gaugeSpace(group));
        ticks.forEach((text, index) => place(text, layout.ticks[index]));
        details.forEach((text, index) => place(text, layout.details[index]));
    });
    return changed;
}

export function DialViewport(props: { option: DataRecord; theme: DataRecord; renderer: 'canvas' | 'svg'; label: string; empty: boolean; events?: ChartEvents; interactionKey?: string }) {
    const release = useRef<(() => void) | undefined>(undefined);
    const onChart = useCallback((chart: ChartInstance | null) => {
        release.current?.(); release.current = undefined;
        if (!chart) return;
        const zr = chart.getZr(), applied = new WeakMap<ChartText, Offset>(), metrics = new WeakMap<ChartText, TextOutset>();
        let fitting = false;
        const rendered = () => {
            if (fitting) return;
            fitting = true;
            try { if (fitGaugeText(chart, applied, metrics)) zr.refreshImmediately(); }
            finally { fitting = false; }
        };
        zr.on('rendered', rendered);
        release.current = () => zr.off('rendered', rendered);
    }, []);
    return <EChartsView {...props} onChart={onChart} />;
}
