import type { GradientColor } from '@w3d/ui/paint-value';

const paints = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

export function radialCanvasPaint(
    ctx: CanvasRenderingContext2D,
    color: GradientColor,
    bounds: { x: number; y: number; width: number; height: number },
    transformColor: (value: string) => string = value => value,
    zeroColor?: string
): string | CanvasPattern {
    const { x: left, y: top, width, height } = bounds;
    const x = color.x ?? .5, y = color.y ?? .5;
    let rx = color.r ?? .5, ry = color.ry ?? rx;
    if (color.cssRadial && width !== 0 && height !== 0) {
        const closest = color.cssRadial.size.startsWith('closest'), corner = color.cssRadial.size.endsWith('corner');
        const dx = (closest ? Math.min(Math.abs(x), Math.abs(1 - x)) : Math.max(Math.abs(x), Math.abs(1 - x))) * Math.abs(width);
        const dy = (closest ? Math.min(Math.abs(y), Math.abs(1 - y)) : Math.max(Math.abs(y), Math.abs(1 - y))) * Math.abs(height);
        if (color.cssRadial.shape === 'circle') {
            const radius = corner ? Math.hypot(dx, dy) : closest ? Math.min(dx, dy) : Math.max(dx, dy);
            rx = radius / Math.abs(width); ry = radius / Math.abs(height);
        } else {
            const scale = corner ? Math.SQRT2 : 1;
            rx = dx * scale / Math.abs(width); ry = dy * scale / Math.abs(height);
        }
    }
    if (rx <= 0 || ry <= 0 || width === 0 || height === 0) return zeroColor ?? transformColor(color.colorStops[color.colorStops.length - 1].color);
    const stops = color.colorStops.map(stop => ({ offset: stop.offset ?? 0, color: transformColor(stop.color ?? '#ffffff') }));
    const key = JSON.stringify([x, y, rx, ry, stops]);
    let cache = paints.get(ctx);
    if (!cache) { cache = new Map(); paints.set(ctx, cache); }
    let pattern = cache.get(key);
    if (pattern) cache.delete(key);
    else {
        const size = 128, margin = size / 2, source = document.createElement('canvas');
        source.width = size + margin * 2; source.height = source.width;
        const painter = source.getContext('2d');
        if (!painter) throw Error('浏览器无法生成径向渐变');
        const centerX = margin + size * x, centerY = margin + size * y;
        painter.translate(centerX, centerY); painter.scale(rx, ry);
        const gradient = painter.createRadialGradient(0, 0, 0, 0, 0, size);
        stops.forEach(stop => gradient.addColorStop(stop.offset, stop.color));
        painter.fillStyle = gradient; painter.fillRect(-centerX / rx, -centerY / ry, source.width / rx, source.height / ry);
        pattern = ctx.createPattern(source, 'no-repeat') || undefined;
        if (!pattern) throw Error('浏览器无法生成径向渐变');
        if (cache.size >= 48) cache.delete(cache.keys().next().value!);
    }
    cache.set(key, pattern);
    pattern.setTransform({ a: width / 128, b: 0, c: 0, d: height / 128, e: left - width / 2, f: top - height / 2 });
    return pattern;
}
