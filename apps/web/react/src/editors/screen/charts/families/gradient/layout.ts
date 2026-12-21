export interface LabelBounds { x: number; y: number; width: number; height: number }
export interface LineLabel { bounds: LabelBounds; fixed: boolean; area?: LabelBounds }
export interface LabelPlacement { x: number; y: number; visible: boolean }

export function layoutLineLabels(labels: LineLabel[], obstacles: LabelBounds[], size: { width: number; height: number }): LabelPlacement[] {
    const occupied = [...obstacles, ...labels.filter(label => label.fixed).map(label => label.bounds)];
    return labels.map(({ bounds, fixed, area }) => {
        if (fixed) return { x: 0, y: 0, visible: true };
        const left = Math.max(2, Math.min(bounds.x, size.width - bounds.width - 2));
        const distance = Math.max(24, bounds.height * 2);
        const minimum = Math.max(2, bounds.y - distance, area ? area.y - bounds.height - 2 : 2);
        const bottom = Math.min(size.height - bounds.height - 2, bounds.y + distance, area ? area.y + area.height + 2 : size.height);
        const top = Math.max(minimum, Math.min(bounds.y, bottom));
        if (bottom < minimum || bounds.width > size.width - 4) return { x: 0, y: 0, visible: false };
        const intervals = occupied.filter(other => left < other.x + other.width + 2 && other.x < left + bounds.width + 2)
            .map(other => ({ start: other.y - bounds.height - 2, end: other.y + other.height + 2 }))
            .sort((a, b) => a.start - b.start);
        const blocked: { start: number; end: number }[] = [];
        for (const interval of intervals) {
            const previous = blocked[blocked.length - 1];
            if (previous && previous.end > interval.start) previous.end = Math.max(previous.end, interval.end);
            else blocked.push({ ...interval });
        }
        const conflict = blocked.find(interval => top > interval.start && top < interval.end);
        const candidates = conflict ? [conflict.start, conflict.end].filter(value => value >= minimum && value <= bottom) : [top];
        if (!candidates.length) return { x: 0, y: 0, visible: false };
        const y = candidates.reduce((nearest, value) => Math.abs(value - top) < Math.abs(nearest - top) ? value : nearest);
        occupied.push({ ...bounds, x: left, y });
        return { x: left - bounds.x, y: y - bounds.y, visible: true };
    });
}
