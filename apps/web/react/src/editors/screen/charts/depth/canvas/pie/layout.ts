export interface PieRect { x: number; y: number; width: number; height: number; dock?: 'left' | 'right' | 'top' | 'bottom' }
export interface PieFrame {
    plot: PieRect;
    centerX: number;
    centerY: number;
    radius: number;
    innerRadius: number;
    depth: number;
    labelWidth: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function fitPieFrame(size: { width: number; height: number }, geometry: { centerX: number; centerY: number; radius: number; innerRadius: number; depth: number; topDepth?: number; yScale: number }, label: { width: number; height: number }, legend?: PieRect, title?: PieRect): PieFrame {
    const plot = { x: 8, y: 8, width: Math.max(0, size.width - 16), height: Math.max(0, size.height - 16) };
    if (title) { const end = plot.y + plot.height; plot.y = Math.max(plot.y, title.y + title.height + 8); plot.height = Math.max(0, end - plot.y); }
    if (legend) {
        const distances = [legend.x, size.width - legend.x - legend.width, legend.y, size.height - legend.y - legend.height];
        const side = legend.dock ? ['left', 'right', 'top', 'bottom'].indexOf(legend.dock) : distances.indexOf(Math.min(...distances));
        if (side === 0) { const end = plot.x + plot.width; plot.x = legend.x + legend.width + 8; plot.width = Math.max(0, end - plot.x); }
        if (side === 1) plot.width = Math.max(0, legend.x - 8 - plot.x);
        if (side === 2) { const end = plot.y + plot.height; plot.y = Math.max(plot.y, legend.y + legend.height + 8); plot.height = Math.max(0, end - plot.y); }
        if (side === 3) plot.height = Math.max(0, legend.y - 8 - plot.y);
    }
    const labelWidth = Math.min(label.width + (label.width > 0 ? 8 : 0), plot.width * 0.23);
    const horizontal = Math.max(0, (plot.width - labelWidth * 2 - 20) / 2);
    const topDepth = geometry.topDepth ?? 0;
    const verticalExtent = geometry.radius * Math.abs(geometry.yScale) * 2 + geometry.depth + topDepth;
    const scale = Math.min(1, geometry.radius > 0 ? horizontal / geometry.radius : 1, verticalExtent > 0 ? Math.max(0, plot.height - label.height - 20) / verticalExtent : 1);
    const radius = Math.max(0, geometry.radius * scale), depth = Math.max(0, geometry.depth * scale), ry = radius * Math.abs(geometry.yScale);
    const marginX = labelWidth + radius + 10, marginY = ry + Math.min(label.height, plot.height) / 2 + 10;
    return {
        plot, radius, depth, innerRadius: Math.min(radius, Math.max(0, geometry.innerRadius * scale)), labelWidth,
        centerX: clamp(geometry.centerX, plot.x + marginX, Math.max(plot.x + marginX, plot.x + plot.width - marginX)),
        centerY: clamp(geometry.centerY, plot.y + marginY + topDepth * scale, Math.max(plot.y + marginY + topDepth * scale, plot.y + plot.height - marginY - depth))
    };
}

export interface PieLabelPlacement {
    index: number;
    angle: number;
    height: number;
    priority: number;
    x: number;
    y: number;
    visible: boolean;
}

export function placePieLabels(labels: { index: number; angle: number; height: number; priority: number }[], frame: PieFrame, yScale: number, lineLength: number): PieLabelPlacement[] {
    const result = labels.map(label => ({ ...label, x: 0, y: frame.centerY + Math.sin(label.angle) * (frame.radius + lineLength) * yScale, visible: false }));
    for (const left of [true, false]) {
        const candidates = result.filter(label => (Math.cos(label.angle) < 0) === left).sort((a, b) => b.priority - a.priority || a.index - b.index);
        let used = 0;
        for (const label of candidates) {
            const height = Math.min(label.height, frame.plot.height), needed = height + (used > 0 ? 4 : 0);
            if (used + needed > frame.plot.height || frame.labelWidth <= 0) continue;
            label.height = height;
            label.visible = true;
            label.x = left ? frame.plot.x : frame.plot.x + frame.plot.width - frame.labelWidth;
            used += needed;
        }
        const visible = candidates.filter(label => label.visible).sort((a, b) => a.y - b.y || a.index - b.index);
        let edge = frame.plot.y;
        for (const label of visible) { label.y = Math.max(label.y, edge + label.height / 2); edge = label.y + label.height / 2 + 4; }
        edge = frame.plot.y + frame.plot.height;
        for (const label of [...visible].reverse()) { label.y = Math.min(label.y, edge - label.height / 2); edge = label.y - label.height / 2 - 4; }
    }
    return result;
}

export function fitPieText(text: string, width: number, measure: (text: string) => number): string {
    if (measure(text) <= width) return text;
    const characters = Array.from(text);
    let min = 0, max = characters.length;
    while (min < max) {
        const middle = Math.ceil((min + max) / 2);
        if (measure(characters.slice(0, middle).join('') + '…') <= width) min = middle;
        else max = middle - 1;
    }
    return min > 0 ? characters.slice(0, min).join('') + '…' : measure('…') <= width ? '…' : '';
}
