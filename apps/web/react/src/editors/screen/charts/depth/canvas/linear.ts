import type { GradientColor } from '@w3d/ui/paint-value';

export function linearCanvasGradient(
    ctx: CanvasRenderingContext2D,
    color: GradientColor,
    bounds: { x: number; y: number; width: number; height: number },
    transformColor: (value: string) => string = value => value
): CanvasGradient {
    const { x, y, width, height } = bounds;
    const endpoints = color as GradientColor & { x2?: number; y2?: number };
    let gradient: CanvasGradient;
    if (color.angle === undefined && (endpoints.x2 !== undefined || endpoints.y2 !== undefined)) {
        gradient = ctx.createLinearGradient(x + width * (color.x ?? 0), y + height * (color.y ?? 0), x + width * (endpoints.x2 ?? 0), y + height * (endpoints.y2 ?? 1));
    } else {
        const angle = ((color.angle ?? 90) - 90) * Math.PI / 180;
        let dx = Math.cos(angle), dy = Math.sin(angle);
        if (color.cssDirection) {
            const directionX = (color.cssDirection.includes('right') ? 1 : -1) * Math.abs(height), directionY = (color.cssDirection.includes('bottom') ? 1 : -1) * Math.abs(width), magnitude = Math.hypot(directionX, directionY) || 1;
            dx = directionX / magnitude; dy = directionY / magnitude;
        }
        const centerX = x + width / 2, centerY = y + height / 2;
        const length = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
        gradient = ctx.createLinearGradient(centerX - dx * length, centerY - dy * length, centerX + dx * length, centerY + dy * length);
    }
    color.colorStops.forEach(stop => gradient.addColorStop(stop.offset ?? 0, transformColor(stop.color ?? '#ffffff')));
    return gradient;
}
