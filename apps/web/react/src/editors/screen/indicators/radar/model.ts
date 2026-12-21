import { analysisNumeric, type ScreenComponent } from '@w3d/screen-core';
import { chartData } from '../../charts/standard/data';
import { option as defaults } from '../../components/Decorates/Mores/RadarCoordinate/defaults';

export function coordinateModel(component: ScreenComponent) {
    const option = { ...defaults, ...component.option },
        data = chartData(component),
        row = data.rows[0];
    const rawX = row
            ? data.value(row, data.channel('x', data.channel('xValue', 'xValue')))
            : undefined,
        rawY = row
            ? data.value(row, data.channel('y', data.channel('yValue', 'yValue')))
            : undefined;
    const x = analysisNumeric(rawX),
        y = analysisNumeric(rawY),
        range =
            Number.isFinite(option.xMax) &&
            option.xMax > 0 &&
            Number.isFinite(option.yMax) &&
            option.yMax > 0;
    const width = component.attr.w,
        height = component.attr.h,
        centerX = width / 2,
        centerY = height / 2,
        axisLength = Math.min(width, height) * 0.35,
        radius = Math.max(0, option.ringRadius - option.ringWidth / 2),
        progress = analysisNumeric(option.ringProgress);
    const fraction = progress === null ? null : Math.max(0, Math.min(100, progress)) / 100,
        angle = fraction === null ? null : fraction * 2 * Math.PI + Math.PI / 2;
    return {
        option,
        width,
        height,
        centerX,
        centerY,
        axisLength,
        radius,
        rawX,
        rawY,
        x,
        y,
        row,
        range,
        progress,
        fraction,
        circumference: 2 * Math.PI * radius,
        ringOffset: fraction === null ? null : 2 * Math.PI * radius * (1 - fraction),
        ringDot:
            angle === null
                ? null
                : { x: centerX + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) },
        point:
            range && x !== null && y !== null
                ? {
                      x: centerX + (x / option.xMax) * axisLength * 0.8,
                      y: centerY - (y / option.yMax) * axisLength * 0.8
                  }
                : null
    };
}
