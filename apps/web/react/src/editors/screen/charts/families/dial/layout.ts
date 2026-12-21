export interface TextBounds { x: number; y: number; width: number; height: number }
export interface ChartSize { width: number; height: number }
export interface TextPlacement { x: number; y: number; visible: boolean }
export interface GaugeSpace { center: { x: number; y: number }; innerRadius: number; outerRadius: number; lines: TextBounds[] }

function inside(bounds: TextBounds, size: ChartSize): TextPlacement {
    return {
        x: Math.max(2, Math.min(bounds.x, size.width - bounds.width - 2)) - bounds.x,
        y: Math.max(2, Math.min(bounds.y, size.height - bounds.height - 2)) - bounds.y,
        visible: true
    };
}

function overlaps(left: TextBounds, right: TextBounds) {
    return left.x < right.x + right.width + 2 && right.x < left.x + left.width + 2
        && left.y < right.y + right.height + 2 && right.y < left.y + left.height + 2;
}

export function layoutGaugeText(ticks: TextBounds[], details: TextBounds[], size: ChartSize, space?: GaugeSpace) {
    const outside = space && space.innerRadius < Math.max(0, ...ticks.map(bounds => Math.hypot(bounds.width, bounds.height)));
    const placements = ticks.map(bounds => {
        const clamped = inside(bounds, size), rect = { ...bounds, x: bounds.x + clamped.x, y: bounds.y + clamped.y };
        if (!space || !space.lines.some(line => overlaps(rect, line))) return clamped;
        const x = rect.x + rect.width / 2 - space.center.x, y = rect.y + rect.height / 2 - space.center.y;
        const half = Math.hypot(rect.width, rect.height) / 2;
        const radius = outside ? space.outerRadius + half + 2 : Math.max(0, space.innerRadius - half - 2);
        const scale = radius / (Math.hypot(x, y) || 1);
        const moved = { ...rect, x: space.center.x + x * scale - rect.width / 2, y: space.center.y + y * scale - rect.height / 2 };
        const fitted = inside(moved, size);
        return { x: moved.x + fitted.x - bounds.x, y: moved.y + fitted.y - bounds.y, visible: true };
    });
    const occupied: TextBounds[] = [];
    // 优先保留量程两端；仅稀疏重叠文字，原始刻度与字体保持。
    const order = ticks.length > 1 ? [0, ticks.length - 1, ...ticks.slice(1, -1).map((_, index) => index + 1)] : ticks.map((_, index) => index);
    for (const index of order) {
        const placement = placements[index], bounds = { ...ticks[index], x: ticks[index].x + placement.x, y: ticks[index].y + placement.y };
        placement.visible = !occupied.some(other => overlaps(bounds, other));
        if (placement.visible) occupied.push(bounds);
    }
    return { ticks: placements, details: details.map(bounds => inside(bounds, size)) };
}
