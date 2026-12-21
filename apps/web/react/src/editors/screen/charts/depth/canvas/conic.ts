export interface ConicPaint {
    type: 'conic';
    angle: number;
    x: number;
    y: number;
    colorStops: Array<{ offset: number; color: string }>;
}

const number = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
const anglePattern = new RegExp(`^(${number})(deg|grad|rad|turn|%)?$`, 'i');

function angleRatio(value: string, percent: boolean): number | null {
    const match = value.match(anglePattern);
    if (!match) return null;
    const amount = Number(match[1]), unit = match[2]?.toLowerCase();
    if (!Number.isFinite(amount) || !unit && amount !== 0 || unit === '%' && !percent) return null;
    return unit === '%' ? amount / 100 : unit === 'turn' ? amount : unit === 'rad' ? amount / (Math.PI * 2) : unit === 'grad' ? amount / 400 : amount / 360;
}

function splitArguments(body: string): string[] | null {
    const result: string[] = [];
    let depth = 0, start = 0;
    for (let index = 0; index < body.length; index++) {
        if (body[index] === '(') depth++;
        else if (body[index] === ')' && --depth < 0) return null;
        else if (body[index] === ',' && depth === 0) { result.push(body.slice(start, index).trim()); start = index + 1; }
    }
    if (depth !== 0) return null;
    result.push(body.slice(start).trim());
    return result.every(Boolean) ? result : null;
}

function colorToken(value: string): string | null {
    const match = value.match(/^(#[0-9a-f]{3,8}|[a-z][\w-]*)(?=\s|\(|$)/i);
    if (!match) return null;
    if (value[match[0].length] !== '(') return match[0];
    let depth = 0;
    for (let index = match[0].length; index < value.length; index++) {
        if (value[index] === '(') depth++;
        else if (value[index] === ')' && --depth === 0) return value.slice(0, index + 1);
    }
    return null;
}

function position(values: string[]): [number, number] | null {
    if (!values.length || values.length > 2) return null;
    const axis = (value: string, horizontal: boolean) => {
        if (value === 'center') return .5;
        if (value === (horizontal ? 'left' : 'top')) return 0;
        if (value === (horizontal ? 'right' : 'bottom')) return 1;
        const match = value.match(new RegExp(`^(${number})%$`));
        if (!match) return value === '0' ? 0 : null;
        const amount = Number(match[1]);
        return Number.isFinite(amount) ? amount / 100 : null;
    };
    if (values.length === 1) {
        if (values[0] === 'top' || values[0] === 'bottom') return [.5, axis(values[0], false)!];
        const x = axis(values[0], true);
        return x === null ? null : [x, .5];
    }
    const swap = ['top', 'bottom'].includes(values[0]) || ['left', 'right'].includes(values[1]);
    const x = axis(values[swap ? 1 : 0], true), y = axis(values[swap ? 0 : 1], false);
    return x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y) ? null : [x, y];
}

function descriptor(value: string): { angle: number; x: number; y: number } | null {
    const tokens = value.toLowerCase().trim().split(/\s+/);
    let angle = 0, x = .5, y = .5, hasAngle = false, hasPosition = false;
    for (let index = 0; index < tokens.length;) {
        if (tokens[index] === 'from' && !hasAngle) {
            const ratio = angleRatio(tokens[index + 1] || '', false);
            if (ratio === null) return null;
            angle = ratio * 360;
            if (!Number.isFinite(angle)) return null;
            hasAngle = true; index += 2;
        } else if (tokens[index] === 'at' && !hasPosition) {
            let end = index + 1;
            while (end < tokens.length && tokens[end] !== 'from') end++;
            const center = position(tokens.slice(index + 1, end));
            if (!center) return null;
            [x, y] = center; hasPosition = true; index = end;
        } else return null;
    }
    return { angle, x, y };
}

export function parseConicGradient(value: string): ConicPaint | null {
    const match = value.trim().match(/^conic-gradient\(([\s\S]*)\)$/i);
    const args = match && splitArguments(match[1]);
    if (!args || !args.length) return null;
    const hasDescriptor = /^(?:from|at)\b/i.test(args[0]);
    const geometry = hasDescriptor ? descriptor(args[0]) : { angle: 0, x: .5, y: .5 };
    if (!geometry) return null;
    const colorArgs = hasDescriptor ? args.slice(1) : args;
    if (!colorArgs.length) return null;
    const stops: Array<{ offset: number | null; color: string }> = [];
    for (const arg of colorArgs) {
        const color = colorToken(arg);
        if (!color) return null;
        const positions = arg.slice(color.length).trim().split(/\s+/).filter(Boolean);
        if (positions.length > 2) return null;
        if (!positions.length) stops.push({ color, offset: null });
        for (const item of positions) {
            const offset = angleRatio(item, true);
            if (offset === null || offset < 0 || offset > 1) return null;
            stops.push({ color, offset });
        }
    }
    if (stops.length === 1) return { type: 'conic', ...geometry, colorStops: [{ color: stops[0].color, offset: 0 }, { color: stops[0].color, offset: 1 }] };
    if (!stops.length) return null;
    stops[0].offset ??= 0; stops[stops.length - 1].offset ??= 1;
    let anchor = 0;
    for (let index = 1; index < stops.length; index++) {
        if (stops[index].offset === null) continue;
        const start = stops[anchor].offset!, end = Math.max(start, stops[index].offset!);
        stops[index].offset = end;
        for (let missing = anchor + 1; missing < index; missing++) stops[missing].offset = start + (end - start) * (missing - anchor) / (index - anchor);
        anchor = index;
    }
    return { type: 'conic', ...geometry, colorStops: stops.map(stop => ({ color: stop.color, offset: stop.offset! })) };
}

const parsedPaints = new Map<string, ConicPaint | null>();

export function readConicPaint(value: unknown): ConicPaint | null {
    if (typeof value !== 'string' || !/^conic-gradient\(/i.test(value.trim())) return null;
    if (!parsedPaints.has(value)) {
        if (parsedPaints.size >= 48) parsedPaints.delete(parsedPaints.keys().next().value!);
        parsedPaints.set(value, parseConicGradient(value));
    }
    const paint = parsedPaints.get(value);
    if (!paint) throw Error('暂不支持该 CSS 渐变，请在色板中重新设置');
    return paint;
}

export function conicCanvasPaint(
    ctx: CanvasRenderingContext2D,
    paint: ConicPaint,
    bounds: { x: number; y: number; width: number; height: number },
    transformColor: (color: string, offset: number) => string = color => color
): CanvasGradient {
    if (typeof ctx.createConicGradient !== 'function') throw Error('当前浏览器不支持圆锥渐变');
    const gradient = ctx.createConicGradient((paint.angle - 90) * Math.PI / 180, bounds.x + bounds.width * paint.x, bounds.y + bounds.height * paint.y);
    paint.colorStops.forEach(stop => gradient.addColorStop(stop.offset, transformColor(stop.color, stop.offset)));
    return gradient;
}
