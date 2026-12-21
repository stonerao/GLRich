export function mixedLabelPoint(x: number, y: number, width: number, height: number, position: string) {
    const points: Record<string, { x: number; y: number; align: CanvasTextAlign; baseline: CanvasTextBaseline }> = {
        top: { x: x + width / 2, y: y - 8, align: 'center', baseline: 'bottom' },
        bottom: { x: x + width / 2, y: y + height + 8, align: 'center', baseline: 'top' },
        left: { x: x - 8, y: y + height / 2, align: 'right', baseline: 'middle' },
        right: { x: x + width + 8, y: y + height / 2, align: 'left', baseline: 'middle' },
        inside: { x: x + width / 2, y: y + height / 2, align: 'center', baseline: 'middle' },
        insideTop: { x: x + width / 2, y: y + 5, align: 'center', baseline: 'top' },
        insideBottom: { x: x + width / 2, y: y + height - 5, align: 'center', baseline: 'bottom' }
    };
    return points[position] || points.top;
}
