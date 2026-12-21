import { adjustColor, getColorStops, getGradientAngle, type ColorStop, type ShadeFactor } from './utils';
import { adjustBrightness, isGradientColor, readCanvasColor } from '../colors';
import { linearCanvasGradient } from '../linear';
import { radialCanvasPaint } from '../radial';
import { conicCanvasPaint, readConicPaint } from '../conic';

function palettePaint(ctx: CanvasRenderingContext2D, value: any, bounds: { x: number; y: number; width: number; height: number }, factor: ShadeFactor = 1): string | CanvasGradient | CanvasPattern | undefined {
    const conic = readConicPaint(value);
    if (conic) return conicCanvasPaint(ctx, conic, bounds, (color, offset) => {
        const shade = typeof factor === 'number' ? factor : factor.min + (factor.max - factor.min) * offset;
        return shade === 1 ? color : adjustBrightness(color, shade);
    });
    const color = readCanvasColor(value);
    if (!isGradientColor(color) || !color.colorStops.length || (color.type !== 'radial' && (color.type !== 'linear' || typeof value !== 'string'))) return undefined;
    const shaded = {
        ...color,
        colorStops: color.colorStops.map(stop => {
            const shade = typeof factor === 'number' ? factor : factor.min + (factor.max - factor.min) * stop.offset;
            return { ...stop, color: shade === 1 ? stop.color : adjustBrightness(stop.color, shade) };
        })
    };
    return color.type === 'radial' ? radialCanvasPaint(ctx, shaded, bounds) : linearCanvasGradient(ctx, shaded, bounds);
}

export const createShadedFill = (ctx: CanvasRenderingContext2D, color: any, coords: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}, factor: ShadeFactor = 0.65) => {
    const safeCoords = {
        x0: Number.isFinite(coords.x0) ? coords.x0 : 0,
        y0: Number.isFinite(coords.y0) ? coords.y0 : 0,
        x1: Number.isFinite(coords.x1) ? coords.x1 : 1,
        y1: Number.isFinite(coords.y1) ? coords.y1 : 1
    };
    const modern = palettePaint(ctx, color, { x: Math.min(safeCoords.x0, safeCoords.x1), y: Math.min(safeCoords.y0, safeCoords.y1), width: Math.abs(safeCoords.x1 - safeCoords.x0), height: Math.abs(safeCoords.y1 - safeCoords.y0) }, factor);
    if (modern !== undefined) return modern;
    const cssAngle = getGradientAngle(color);
    const angle = ((cssAngle - 90) * Math.PI) / 180;
    const centerX = (safeCoords.x0 + safeCoords.x1) / 2;
    const centerY = (safeCoords.y0 + safeCoords.y1) / 2;
    const length = Math.max(Math.abs(safeCoords.x1 - safeCoords.x0), Math.abs(safeCoords.y1 - safeCoords.y0), 50);
    const gradientX0 = centerX - (Math.cos(angle) * length) / 2;
    const gradientY0 = centerY - (Math.sin(angle) * length) / 2;
    const gradientX1 = centerX + (Math.cos(angle) * length) / 2;
    const gradientY1 = centerY + (Math.sin(angle) * length) / 2;
    const stops = getColorStops(color);
    const gradient = ctx.createLinearGradient(gradientX0, gradientY0, gradientX1, gradientY1);
    stops.forEach((stop: ColorStop) => {
        const currentFactor = typeof factor === 'number' ? factor : factor.min + (factor.max - factor.min) * stop.offset;
        gradient.addColorStop(stop.offset, adjustColor(stop.color, currentFactor));
    });
    return gradient;
};
export const createLegendFill = (ctx: CanvasRenderingContext2D, color: any, x: number, centerY: number, width: number, height: number): CanvasGradient | CanvasPattern | string => {
    const modern = palettePaint(ctx, color, { x, y: centerY - height / 2, width, height });
    if (modern !== undefined) return modern;
    if (typeof color === 'object' && color?.type === 'linear' && Array.isArray(color.colorStops)) {
        const gradient = ctx.createLinearGradient(x, centerY - height / 2, x + width, centerY + height / 2);
        color.colorStops.forEach((stop: any) => {
            if (stop && typeof stop.color === 'string') {
                const offset = typeof stop.offset === 'number' ? stop.offset : 0;
                gradient.addColorStop(offset, stop.color);
            }
        });
        return gradient;
    }
    if (typeof color === 'string') {
        return color;
    }
    return '#00d4ff';
};
export const bindLegendIcon = (ctx: CanvasRenderingContext2D, icon: string | undefined, x: number, centerY: number, width: number, height: number, fillStyle: CanvasGradient | CanvasPattern | string) => {
    const halfHeight = height / 2;
    const normalizedIcon = typeof icon === 'string' && icon !== '' ? icon : 'rect';
    if (normalizedIcon === 'none') {
        return;
    }
    ctx.save();
    const applyFill = () => {
        ctx.fillStyle = fillStyle;
        ctx.fill();
    };
    switch (normalizedIcon) {
        case 'circle': {
            ctx.beginPath();
            ctx.arc(x + width / 2, centerY, Math.min(width, height) / 2, 0, Math.PI * 2);
            applyFill();
            break;
        }
        case 'roundRect': {
            const radius = Math.min(width, height) / 4;
            ctx.beginPath();
            ctx.moveTo(x + radius, centerY - halfHeight);
            ctx.lineTo(x + width - radius, centerY - halfHeight);
            ctx.quadraticCurveTo(x + width, centerY - halfHeight, x + width, centerY - halfHeight + radius);
            ctx.lineTo(x + width, centerY + halfHeight - radius);
            ctx.quadraticCurveTo(x + width, centerY + halfHeight, x + width - radius, centerY + halfHeight);
            ctx.lineTo(x + radius, centerY + halfHeight);
            ctx.quadraticCurveTo(x, centerY + halfHeight, x, centerY + halfHeight - radius);
            ctx.lineTo(x, centerY - halfHeight + radius);
            ctx.quadraticCurveTo(x, centerY - halfHeight, x + radius, centerY - halfHeight);
            ctx.closePath();
            applyFill();
            break;
        }
        case 'triangle': {
            ctx.beginPath();
            ctx.moveTo(x + width / 2, centerY - halfHeight);
            ctx.lineTo(x, centerY + halfHeight);
            ctx.lineTo(x + width, centerY + halfHeight);
            ctx.closePath();
            applyFill();
            break;
        }
        case 'diamond': {
            ctx.beginPath();
            ctx.moveTo(x + width / 2, centerY - halfHeight);
            ctx.lineTo(x + width, centerY);
            ctx.lineTo(x + width / 2, centerY + halfHeight);
            ctx.lineTo(x, centerY);
            ctx.closePath();
            applyFill();
            break;
        }
        case 'pin': {
            const radius = Math.min(width, height) / 2;
            const circleCenterY = centerY - radius * 0.2;
            ctx.beginPath();
            ctx.arc(x + width / 2, circleCenterY, radius * 0.6, 0, Math.PI * 2);
            applyFill();
            ctx.beginPath();
            ctx.moveTo(x + width / 2, centerY + halfHeight);
            ctx.lineTo(x + width * 0.2, circleCenterY + radius * 0.6);
            ctx.lineTo(x + width * 0.8, circleCenterY + radius * 0.6);
            ctx.closePath();
            applyFill();
            break;
        }
        case 'arrow': {
            ctx.beginPath();
            ctx.moveTo(x, centerY - halfHeight * 0.5);
            ctx.lineTo(x + width * 0.6, centerY - halfHeight * 0.5);
            ctx.lineTo(x + width * 0.6, centerY - halfHeight);
            ctx.lineTo(x + width, centerY);
            ctx.lineTo(x + width * 0.6, centerY + halfHeight);
            ctx.lineTo(x + width * 0.6, centerY + halfHeight * 0.5);
            ctx.lineTo(x, centerY + halfHeight * 0.5);
            ctx.closePath();
            applyFill();
            break;
        }
        case 'line': {
            ctx.strokeStyle = fillStyle as CanvasGradient | CanvasPattern | string;
            ctx.lineWidth = Math.max(2, height / 3);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x, centerY);
            ctx.lineTo(x + width, centerY);
            ctx.stroke();
            break;
        }
        default: {
            ctx.fillStyle = fillStyle;
            ctx.fillRect(x, centerY - halfHeight, width, height);
            break;
        }
    }
    ctx.restore();
};
export interface BarBorder {
    borderWidth?: number | null;
    borderColor?: string;
    borderType?: string;
}
export interface bindBarOptions {
    ctx: CanvasRenderingContext2D;
    x: number;
    y: number;
    width: number;
    height: number;
    color: any;
    depth: number;
    angle: number;
    barStyle: 'cube' | 'cylinder';
    border?: BarBorder;
    cylinderDepthRatio?: number;
}
export const strokeBarOutline = (options: bindBarOptions, horizontal: boolean) => {
    const { ctx, x, y, width, height, depth, angle, barStyle, border } = options;
    const lineWidth = border?.borderWidth ?? 0;
    if (lineWidth <= 0) return;
    ctx.save();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = border?.borderColor || '#333333';
    ctx.setLineDash(border?.borderType === 'dashed' ? [lineWidth * 4, lineWidth * 2] : border?.borderType === 'dotted' ? [lineWidth, lineWidth * 2] : []);
    ctx.beginPath();
    if (barStyle === 'cylinder') {
        const radius = depth * (options.cylinderDepthRatio ?? 0.4);
        const rx = horizontal ? radius : width / 2, ry = horizontal ? height / 2 : radius;
        if (horizontal) {
            ctx.moveTo(x + rx, y);
            ctx.lineTo(x + width - rx, y);
            ctx.ellipse(x + width - rx, y + ry, rx, ry, 0, -Math.PI / 2, Math.PI / 2);
            ctx.lineTo(x + rx, y + height);
            ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI / 2, Math.PI * 1.5);
        }
        else {
            ctx.moveTo(x, y + ry);
            ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI * 2);
            ctx.lineTo(x + width, y + height - ry);
            ctx.ellipse(x + rx, y + height - ry, rx, ry, 0, 0, Math.PI);
        }
    }
    else {
        const dx = depth * Math.cos(angle), dy = -depth * Math.sin(angle);
        ctx.moveTo(x, y + height); ctx.lineTo(x, y); ctx.lineTo(x + dx, y + dy);
        ctx.lineTo(x + dx + width, y + dy); ctx.lineTo(x + dx + width, y + dy + height); ctx.lineTo(x + width, y + height);
    }
    ctx.closePath(); ctx.stroke(); ctx.restore();
};
export const bindVerticalBar = (options: bindBarOptions) => {
    const { ctx, x, y, width: barWidthPx, height: barHeight, color, depth, angle, barStyle } = options;
    const topX = x + depth * Math.cos(angle);
    const topY = y - depth * Math.sin(angle);
    if (barStyle === 'cylinder') {
        bindVerticalCylinder(ctx, x, y, barWidthPx, barHeight, color, depth);
    }
    else {
        bindVerticalCube(ctx, x, y, barWidthPx, barHeight, color, depth, angle, topX, topY);
    }
    strokeBarOutline(options, false);
};
const bindVerticalCylinder = (ctx: CanvasRenderingContext2D, x: number, y: number, barWidthPx: number, barHeight: number, color: any, depth: number) => {
    const radiusX = barWidthPx / 2;
    const radiusY = depth * 0.4;
    const centerX = x + radiusX;
    ctx.save();
    const bodyFill = palettePaint(ctx, color, { x, y, width: barWidthPx, height: barHeight });
    if (bodyFill !== undefined) ctx.fillStyle = bodyFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const gradient = ctx.createLinearGradient(x, y, x + barWidthPx, y);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        const gradient = ctx.createLinearGradient(x, y, x + barWidthPx, y);
        gradient.addColorStop(0, adjustColor(color, 0.7));
        gradient.addColorStop(0.3, adjustColor(color, 1.1));
        gradient.addColorStop(0.5, color);
        gradient.addColorStop(0.7, adjustColor(color, 0.8));
        gradient.addColorStop(1, adjustColor(color, 0.5));
        ctx.fillStyle = gradient;
    }
    ctx.beginPath();
    ctx.moveTo(x, y + radiusY);
    ctx.lineTo(x, y + barHeight - radiusY);
    ctx.ellipse(centerX, y + barHeight - radiusY, radiusX, radiusY, 0, Math.PI, 0, true);
    ctx.lineTo(x + barWidthPx, y + radiusY);
    ctx.ellipse(centerX, y + radiusY, radiusX, radiusY, 0, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    const capFill = palettePaint(ctx, color, { x, y, width: barWidthPx, height: radiusY * 2 }, 1.2);
    if (capFill !== undefined) ctx.fillStyle = capFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const gradient = ctx.createLinearGradient(x, y, x + barWidthPx, y + radiusY * 2);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, adjustColor(stop.color, 1.2));
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = adjustColor(color, 1.2);
    }
    ctx.beginPath();
    ctx.ellipse(centerX, y + radiusY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    const highlight = ctx.createLinearGradient(x, y, x + barWidthPx * 0.3, y);
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.moveTo(x, y + radiusY);
    ctx.lineTo(x, y + barHeight - radiusY);
    ctx.quadraticCurveTo(x + barWidthPx * 0.15, y + barHeight - radiusY, x + barWidthPx * 0.3, y + barHeight - radiusY * 0.8);
    ctx.lineTo(x + barWidthPx * 0.3, y + radiusY * 0.8);
    ctx.quadraticCurveTo(x + barWidthPx * 0.15, y + radiusY, x, y + radiusY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
};
const bindVerticalCube = (ctx: CanvasRenderingContext2D, x: number, y: number, barWidthPx: number, barHeight: number, color: any, _depth: number, _angle: number, topX: number, topY: number) => {
    ctx.save();
    const topFill = palettePaint(ctx, color, { x, y, width: barWidthPx, height: barHeight });
    if (topFill !== undefined) ctx.fillStyle = topFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const cssAngle = getGradientAngle(color);
        const gradientAngle = ((cssAngle - 90) * Math.PI) / 180;
        const centerX = x + barWidthPx / 2;
        const centerY = y + barHeight / 2;
        const length = Math.max(barWidthPx, barHeight);
        const gradientX0 = centerX - (Math.cos(gradientAngle) * length) / 2;
        const gradientY0 = centerY - (Math.sin(gradientAngle) * length) / 2;
        const gradientX1 = centerX + (Math.cos(gradientAngle) * length) / 2;
        const gradientY1 = centerY + (Math.sin(gradientAngle) * length) / 2;
        const gradient = ctx.createLinearGradient(gradientX0, gradientY0, gradientX1, gradientY1);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = color;
    }
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(topX, topY);
    ctx.lineTo(topX + barWidthPx, topY);
    ctx.lineTo(x + barWidthPx, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = createShadedFill(ctx, color, { x0: x + barWidthPx, y0: y, x1: topX + barWidthPx, y1: y + barHeight }, { min: 0.35, max: 0.7 });
    ctx.beginPath();
    ctx.moveTo(x + barWidthPx, y);
    ctx.lineTo(topX + barWidthPx, topY);
    ctx.lineTo(topX + barWidthPx, topY + barHeight);
    ctx.lineTo(x + barWidthPx, y + barHeight);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    const frontFill = palettePaint(ctx, color, { x, y, width: barWidthPx, height: barHeight });
    if (frontFill !== undefined) ctx.fillStyle = frontFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const cssAngle = getGradientAngle(color);
        const gradientAngle = ((cssAngle - 90) * Math.PI) / 180;
        const centerX = x + barWidthPx / 2;
        const centerY = y + barHeight / 2;
        const length = Math.max(barWidthPx, barHeight);
        const gradientX0 = centerX - (Math.cos(gradientAngle) * length) / 2;
        const gradientY0 = centerY - (Math.sin(gradientAngle) * length) / 2;
        const gradientX1 = centerX + (Math.cos(gradientAngle) * length) / 2;
        const gradientY1 = centerY + (Math.sin(gradientAngle) * length) / 2;
        const gradient = ctx.createLinearGradient(gradientX0, gradientY0, gradientX1, gradientY1);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = color;
    }
    ctx.fillRect(x, y, barWidthPx, barHeight);
    const highlight = ctx.createLinearGradient(x, y, x + barWidthPx / 3, y);
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = highlight;
    ctx.fillRect(x, y, barWidthPx / 3, barHeight);
    ctx.restore();
};
export const bindHorizontalBar = (options: bindBarOptions) => {
    const { ctx, x, y, width: barLength, height: barHeightPx, color, depth, angle, barStyle } = options;
    const topY = y - depth * Math.sin(angle);
    const topX = x + depth * Math.cos(angle);
    if (barStyle === 'cylinder') {
        bindHorizontalCylinder(ctx, x, y, barLength, barHeightPx, color, depth);
    }
    else {
        bindHorizontalCube(ctx, x, y, barLength, barHeightPx, color, depth, angle, topX, topY);
    }
    strokeBarOutline(options, true);
};
const bindHorizontalCylinder = (ctx: CanvasRenderingContext2D, x: number, y: number, barLength: number, barHeightPx: number, color: any, depth: number) => {
    const radiusY = barHeightPx / 2;
    const radiusX = depth * 0.4;
    const centerY = y + radiusY;
    ctx.save();
    const bodyFill = palettePaint(ctx, color, { x, y, width: barLength, height: barHeightPx });
    if (bodyFill !== undefined) ctx.fillStyle = bodyFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const gradient = ctx.createLinearGradient(x, y, x, y + barHeightPx);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        const gradient = ctx.createLinearGradient(x, y, x, y + barHeightPx);
        gradient.addColorStop(0, adjustColor(color, 1.1));
        gradient.addColorStop(0.3, adjustColor(color, 1.0));
        gradient.addColorStop(0.5, color);
        gradient.addColorStop(0.7, adjustColor(color, 0.8));
        gradient.addColorStop(1, adjustColor(color, 0.6));
        ctx.fillStyle = gradient;
    }
    ctx.beginPath();
    ctx.moveTo(x + radiusX, y);
    ctx.lineTo(x + barLength - radiusX, y);
    ctx.ellipse(x + barLength - radiusX, centerY, radiusX, radiusY, 0, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + radiusX, y + barHeightPx);
    ctx.ellipse(x + radiusX, centerY, radiusX, radiusY, 0, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    const capFill = palettePaint(ctx, color, { x: x + barLength - radiusX * 2, y, width: radiusX * 2, height: barHeightPx }, 1.2);
    if (capFill !== undefined) ctx.fillStyle = capFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const gradient = ctx.createLinearGradient(x + barLength - radiusX * 2, y, x + barLength, y + barHeightPx);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, adjustColor(stop.color, 1.2));
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = adjustColor(color, 1.2);
    }
    ctx.beginPath();
    ctx.ellipse(x + barLength - radiusX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    const highlight = ctx.createLinearGradient(x, y, x, y + barHeightPx * 0.3);
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.moveTo(x + radiusX, y);
    ctx.lineTo(x + barLength - radiusX, y);
    ctx.quadraticCurveTo(x + barLength - radiusX * 0.8, y + barHeightPx * 0.15, x + barLength - radiusX * 0.6, y + barHeightPx * 0.3);
    ctx.lineTo(x + radiusX * 0.6, y + barHeightPx * 0.3);
    ctx.quadraticCurveTo(x + radiusX * 0.8, y + barHeightPx * 0.15, x + radiusX, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
};
const bindHorizontalCube = (ctx: CanvasRenderingContext2D, x: number, y: number, barLength: number, barHeightPx: number, color: any, _depth: number, _angle: number, topX: number, topY: number) => {
    ctx.save();
    const topFill = palettePaint(ctx, color, { x, y, width: barLength, height: barHeightPx });
    if (topFill !== undefined) ctx.fillStyle = topFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const cssAngle = getGradientAngle(color);
        const gradientAngle = ((cssAngle - 90) * Math.PI) / 180;
        const centerX = x + barLength / 2;
        const centerY = y + barHeightPx / 2;
        const length = Math.max(barLength, barHeightPx);
        const gradientX0 = centerX - (Math.cos(gradientAngle) * length) / 2;
        const gradientY0 = centerY - (Math.sin(gradientAngle) * length) / 2;
        const gradientX1 = centerX + (Math.cos(gradientAngle) * length) / 2;
        const gradientY1 = centerY + (Math.sin(gradientAngle) * length) / 2;
        const gradient = ctx.createLinearGradient(gradientX0, gradientY0, gradientX1, gradientY1);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = color;
    }
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(topX, topY);
    ctx.lineTo(topX + barLength, topY);
    ctx.lineTo(x + barLength, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = createShadedFill(ctx, color, { x0: x, y0: y + barHeightPx, x1: x + barLength, y1: topY + barHeightPx }, { min: 0.35, max: 0.7 });
    ctx.beginPath();
    ctx.moveTo(x, y + barHeightPx);
    ctx.lineTo(topX, topY + barHeightPx);
    ctx.lineTo(topX + barLength, topY + barHeightPx);
    ctx.lineTo(x + barLength, y + barHeightPx);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = createShadedFill(ctx, color, { x0: x + barLength, y0: y, x1: topX + barLength, y1: topY + barHeightPx }, { min: 0.35, max: 0.7 });
    ctx.beginPath();
    ctx.moveTo(x + barLength, y);
    ctx.lineTo(topX + barLength, topY);
    ctx.lineTo(topX + barLength, topY + barHeightPx);
    ctx.lineTo(x + barLength, y + barHeightPx);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    const frontFill = palettePaint(ctx, color, { x, y, width: barLength, height: barHeightPx });
    if (frontFill !== undefined) ctx.fillStyle = frontFill;
    else if (typeof color === 'object' && color.type === 'linear') {
        const cssAngle = getGradientAngle(color);
        const gradientAngle = ((cssAngle - 90) * Math.PI) / 180;
        const centerX = x + barLength / 2;
        const centerY = y + barHeightPx / 2;
        const length = Math.max(barLength, barHeightPx);
        const gradientX0 = centerX - (Math.cos(gradientAngle) * length) / 2;
        const gradientY0 = centerY - (Math.sin(gradientAngle) * length) / 2;
        const gradientX1 = centerX + (Math.cos(gradientAngle) * length) / 2;
        const gradientY1 = centerY + (Math.sin(gradientAngle) * length) / 2;
        const gradient = ctx.createLinearGradient(gradientX0, gradientY0, gradientX1, gradientY1);
        color.colorStops?.forEach((stop: any) => {
            gradient.addColorStop(stop.offset, stop.color);
        });
        ctx.fillStyle = gradient;
    }
    else {
        ctx.fillStyle = color;
    }
    ctx.fillRect(x, y, barLength, barHeightPx);
    const highlight = ctx.createLinearGradient(x, y, x, y + barHeightPx / 3);
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = highlight;
    ctx.fillRect(x, y, barLength, barHeightPx / 3);
    ctx.restore();
};
