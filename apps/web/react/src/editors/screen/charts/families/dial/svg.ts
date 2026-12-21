import type { ChartInstance } from '../../../runtime/EChartsView';
import type { TextBounds } from './layout';

export function svgTextBounds(chart: ChartInstance) {
    const result = new Map<number, TextBounds>(), svg = chart.getDom().querySelector('svg'), root = svg?.getCTM();
    if (!svg || !root || root.a * root.d - root.b * root.c === 0) return result;
    const nodes = Array.from(svg.querySelectorAll('text'));
    const spans = chart.getZr().storage.getDisplayList().filter(element => {
        const style = element.style as { text?: unknown; x?: unknown; y?: unknown };
        return element.type === 'tspan' && !element.invisible && String(style.text ?? '') !== ''
            && !Number.isNaN(Number(style.x)) && !Number.isNaN(Number(style.y));
    });
    if (nodes.length !== spans.length) return result;
    const inverse = root.inverse();
    nodes.forEach((node, index) => {
        const transform = node.getCTM();
        if (!transform) return;
        const box = node.getBBox(), matrix = inverse.multiply(transform);
        const points = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
            .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
        const x = Math.min(...points.map(point => point.x)), y = Math.min(...points.map(point => point.y));
        result.set(spans[index].id, { x, y, width: Math.max(...points.map(point => point.x)) - x, height: Math.max(...points.map(point => point.y)) - y });
    });
    return result;
}
