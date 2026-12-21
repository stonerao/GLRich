import { resolveResponsiveRect, type PreviewBoxSize, type PreviewRect, type ResponsiveAxisMode, type ResponsiveConfig } from './responsive.js';

const keys = ['x', 'y', 'w', 'h'] as const;
const close = (left: number, right: number) => Math.abs(left - right) < 1e-7;
const sizeLimit = (value: number, min?: number, max?: number) => Math.max(1, Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value)));

// 覆写使用母版单位。由投影矩形反解，避免把档案像素再投影一次。
export function invertResponsiveRect(attr: PreviewRect, responsive: Partial<ResponsiveConfig> | undefined,
    base: PreviewBoxSize, target: PreviewBoxSize, desired: PreviewRect): PreviewRect {
    const current = resolveResponsiveRect(attr, responsive, base, target);
    if (keys.every(key => close(current[key], desired[key]))) return attr;
    const xMode: ResponsiveAxisMode = responsive?.enabled ? responsive.xMode || 'scale' : 'scale';
    const yMode: ResponsiveAxisMode = responsive?.enabled ? responsive.yMode || 'scale' : 'scale';
    const sx = Math.max(1, target.width) / Math.max(1, base.width), sy = Math.max(1, target.height) / Math.max(1, base.height);
    const next = { ...desired, w: sizeLimit(desired.w, responsive?.minWidth, responsive?.maxWidth), h: sizeLimit(desired.h, responsive?.minHeight, responsive?.maxHeight) };
    const changedWidth = !close(current.w, next.w), changedHeight = !close(current.h, next.h);
    const coupledSize = responsive?.enabled && responsive.keepAspectRatio && (xMode === 'stretch' || yMode === 'stretch') && (changedWidth || changedHeight);
    const scaleFor = (mode: ResponsiveAxisMode, scale: number, delta: number, length: number) => {
        if (mode === 'scale' || mode === 'center') return scale;
        if (mode === 'stretch') return length > delta ? length / (length - delta) : Infinity;
        return 1;
    };
    const ux = scaleFor(xMode, sx, target.width - base.width, next.w), uy = scaleFor(yMode, sy, target.height - base.height, next.h);
    const uniform = xMode === 'stretch' && yMode !== 'stretch' ? ux : yMode === 'stretch' && xMode !== 'stretch' ? uy : Math.min(ux, uy);
    const rawSize = (mode: ResponsiveAxisMode, length: number, scale: number, delta: number) => {
        if (responsive?.enabled && responsive.keepAspectRatio) return length / (Number.isFinite(uniform) ? uniform : 1);
        if (mode === 'scale') return length / scale;
        if (mode === 'stretch') return length - delta;
        return length;
    };
    const w = changedWidth || coupledSize ? Math.max(1, rawSize(xMode, next.w, sx, target.width - base.width)) : attr.w;
    const h = changedHeight || coupledSize ? Math.max(1, rawSize(yMode, next.h, sy, target.height - base.height)) : attr.h;
    const offset = (mode: ResponsiveAxisMode, value: number, length: number, rawLength: number, baseLength: number, targetLength: number, scale: number) => {
        if (mode === 'scale') return value / scale;
        if (mode === 'end') return baseLength - rawLength - Math.max(0, targetLength - value - length);
        if (mode === 'center') return (value + length / 2 - targetLength / 2) / scale + baseLength / 2 - rawLength / 2;
        return value;
    };
    const raw = { x: offset(xMode, next.x, next.w, w, base.width, target.width, sx), y: offset(yMode, next.y, next.h, h, base.height, target.height, sy), w, h };
    for (const key of keys) raw[key] = close(raw[key], attr[key]) ? attr[key] : Math.round(raw[key] * 1e9) / 1e9;
    const projected = resolveResponsiveRect(raw, responsive, base, target);
    const distance = (rect: PreviewRect) => keys.reduce((sum, key) => sum + (rect[key] - next[key]) ** 2, 0);
    return distance(projected) < distance(current) ? raw : attr;
}
