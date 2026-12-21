import { buildFontString, formatAxisLabelValue, getAxisLineStyle, getSplitLineStyle, type BarLayout } from './utils';
import { wrapText } from '../../../../runtime/echarts/text-wrap';
export interface AxisBindOptions {
    ctx: CanvasRenderingContext2D;
    direction: 'vertical' | 'horizontal';
    padding: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    };
    chartWidth: number;
    chartHeight: number;
    xAxisConfig: any;
    yAxisConfig: any;
    textColor: string;
    lineColor: string;
    tickValues: number[];
    valueAxisTickFormatter?: (value: number) => string;
    getValueRatio: (value: number) => number;
    barLayouts: BarLayout[];
    data: any[];
    categoryField: string;
}
export const bindSplitLines = (options: AxisBindOptions) => {
    const { ctx, direction, padding, chartWidth, chartHeight, xAxisConfig, yAxisConfig, lineColor, tickValues, getValueRatio } = options;
    const valueAxisConfig = direction === 'vertical' ? yAxisConfig : xAxisConfig;
    const valueSplitStyle = getSplitLineStyle(valueAxisConfig, lineColor, 1);
    if (valueAxisConfig.show === false || valueAxisConfig.splitLine?.show === false)
        return;
    ctx.save();
    ctx.strokeStyle = valueSplitStyle.color;
    ctx.lineWidth = valueSplitStyle.width;
    if (valueSplitStyle.dash.length > 0) {
        ctx.setLineDash(valueSplitStyle.dash);
    }
    tickValues.forEach((tickValue) => {
        const ratio = getValueRatio(tickValue);
        if (direction === 'vertical') {
            const y = padding.top + chartHeight * (1 - ratio);
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(padding.left + chartWidth, y);
            ctx.stroke();
        }
        else {
            const x = padding.left + chartWidth * ratio;
            ctx.beginPath();
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, padding.top + chartHeight);
            ctx.stroke();
        }
    });
    ctx.restore();
};
export const bindAxisLines = (options: AxisBindOptions) => {
    const { ctx, padding, chartWidth, chartHeight, xAxisConfig, yAxisConfig, lineColor } = options;
    const xAxisLineStyle = getAxisLineStyle(xAxisConfig, lineColor, 1);
    const yAxisLineStyle = getAxisLineStyle(yAxisConfig, lineColor, 1);
    if (xAxisConfig.show !== false && xAxisConfig.axisLine?.show === true) {
        ctx.save();
        ctx.strokeStyle = xAxisLineStyle.color;
        ctx.lineWidth = xAxisLineStyle.width;
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top + chartHeight);
        ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
        ctx.stroke();
        ctx.restore();
    }
    if (yAxisConfig.show !== false && yAxisConfig.axisLine?.show === true) {
        ctx.save();
        ctx.strokeStyle = yAxisLineStyle.color;
        ctx.lineWidth = yAxisLineStyle.width;
        ctx.beginPath();
        ctx.moveTo(padding.left, padding.top);
        ctx.lineTo(padding.left, padding.top + chartHeight);
        ctx.stroke();
        ctx.restore();
    }
};
export const bindAxisLabels = (options: AxisBindOptions) => {
    const { ctx, direction, padding, chartWidth, chartHeight, xAxisConfig, yAxisConfig, textColor, tickValues, getValueRatio, barLayouts, data, categoryField, valueAxisTickFormatter } = options;
    const valueAxisConfig = direction === 'vertical' ? yAxisConfig : xAxisConfig;
    const categoryAxisConfig = direction === 'vertical' ? xAxisConfig : yAxisConfig;
    const valueAxisLabel = valueAxisConfig.axisLabel || {};
    const categoryAxisLabel = categoryAxisConfig.axisLabel || {};
    const shouldShowValueAxis = (valueAxisConfig.show === undefined || valueAxisConfig.show !== false) &&
        (valueAxisLabel.show === undefined || valueAxisLabel.show !== false);
    if (shouldShowValueAxis && tickValues.length > 0) {
        ctx.save();
        ctx.fillStyle = valueAxisLabel.color || textColor;
        const fontSize = valueAxisLabel.fontSize || 12;
        const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
        ctx.font = buildFontString(valueAxisLabel, fontSize, valueAxisLabel.fontFamily || 'Arial');
        const margin = typeof valueAxisLabel.margin === 'number' ? valueAxisLabel.margin : (direction === 'vertical' ? 8 : 8);
        const rotate = typeof valueAxisLabel.rotate === 'number' ? valueAxisLabel.rotate : 0;
        const wrapCfg = valueAxisLabel.__textWrap;
        const valueTicks = direction === 'vertical' ? tickValues.slice().reverse() : tickValues;
        const minLabelGap = fontSize * 1.1;
        let lastDrawnPos: number | null = null;
        let lastDrawnGap: number = minLabelGap;
        valueTicks.forEach((tickValue) => {
            const ratio = getValueRatio(tickValue);
            const labelText = valueAxisTickFormatter ? valueAxisTickFormatter(tickValue) : formatAxisLabelValue(tickValue, valueAxisLabel);
            if (!labelText || labelText.trim() === '')
                return;
            const wrapped = wrapText(labelText, wrapCfg);
            const lines = wrapped.split('\n').filter(l => l !== '');
            const dynamicGap = Math.max(minLabelGap, lineHeight * Math.max(lines.length, 1));
            if (direction === 'vertical') {
                const y = padding.top + chartHeight * (1 - ratio);
                if (lastDrawnPos !== null && Math.abs(y - lastDrawnPos) < Math.max(dynamicGap, lastDrawnGap))
                    return;
                const x = Math.max(5, padding.left - margin);
                if (rotate !== 0) {
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate((rotate * Math.PI) / 180);
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    if (lines.length <= 1) {
                        ctx.fillText(labelText, 0, 0);
                    }
                    else {
                        const start = -((lines.length - 1) * lineHeight) / 2;
                        lines.forEach((t, i) => {
                            ctx.fillText(t, 0, start + i * lineHeight);
                        });
                    }
                    ctx.restore();
                }
                else {
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    if (lines.length <= 1) {
                        ctx.fillText(labelText, x, y);
                    }
                    else {
                        const start = y - ((lines.length - 1) * lineHeight) / 2;
                        lines.forEach((t, i) => {
                            ctx.fillText(t, x, start + i * lineHeight);
                        });
                    }
                }
                lastDrawnPos = y;
                lastDrawnGap = dynamicGap;
            }
            else {
                const x = padding.left + chartWidth * ratio;
                const y = padding.top + chartHeight + margin;
                if (rotate !== 0) {
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate((rotate * Math.PI) / 180);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    if (lines.length <= 1) {
                        ctx.fillText(labelText, 0, 0);
                    }
                    else {
                        lines.forEach((t, i) => {
                            ctx.fillText(t, 0, i * lineHeight);
                        });
                    }
                    ctx.restore();
                }
                else {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    if (lines.length <= 1) {
                        ctx.fillText(labelText, x, y);
                    }
                    else {
                        lines.forEach((t, i) => {
                            ctx.fillText(t, x, y + i * lineHeight);
                        });
                    }
                }
            }
        });
        ctx.restore();
    }
    if (categoryAxisConfig.show !== false && categoryAxisLabel.show !== false) {
        ctx.save();
        ctx.fillStyle = categoryAxisLabel.color || textColor;
        ctx.font = buildFontString(categoryAxisLabel, categoryAxisLabel.fontSize || 12, categoryAxisLabel.fontFamily || 'Arial');
        const fontSize = categoryAxisLabel.fontSize || 12;
        const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
        const wrapCfg = categoryAxisLabel.__textWrap;
        const categoryRotate = typeof categoryAxisLabel.rotate === 'number' ? categoryAxisLabel.rotate : 0;
        const categoryMargin = typeof categoryAxisLabel.margin === 'number' ? categoryAxisLabel.margin : 8;
        data.forEach((item: any, categoryIndex: number) => {
            const layout = barLayouts[categoryIndex];
            const categoryName = (item?.[categoryField] ?? `Item ${categoryIndex + 1}`).toString();
            const wrapped = wrapText(categoryName, wrapCfg);
            const lines = wrapped.split('\n').filter(l => l !== '');
            const centerRatio = (layout.categoryStartRatio + layout.categoryEndRatio) / 2;
            if (direction === 'vertical') {
                const x = padding.left + centerRatio * chartWidth;
                const baseY = padding.top + chartHeight + categoryMargin;
                if (categoryRotate !== 0) {
                    ctx.save();
                    ctx.translate(x, baseY);
                    ctx.rotate((categoryRotate * Math.PI) / 180);
                    ctx.textAlign = categoryRotate < 0 ? 'right' : 'left';
                    ctx.textBaseline = 'middle';
                    if (lines.length <= 1) {
                        ctx.fillText(categoryName, 0, 0);
                    }
                    else {
                        lines.forEach((t, i) => {
                            ctx.fillText(t, 0, i * lineHeight);
                        });
                    }
                    ctx.restore();
                }
                else {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    if (lines.length <= 1) {
                        ctx.fillText(categoryName, x, baseY);
                    }
                    else {
                        lines.forEach((t, i) => {
                            ctx.fillText(t, x, baseY + i * lineHeight);
                        });
                    }
                }
            }
            else {
                const y = padding.top + centerRatio * chartHeight;
                const x = padding.left - categoryMargin;
                if (categoryRotate !== 0) {
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate((categoryRotate * Math.PI) / 180);
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    if (lines.length <= 1) {
                        ctx.fillText(categoryName, 0, 0);
                    }
                    else {
                        const total = lines.length * lineHeight;
                        const startY = -total / 2 + lineHeight / 2;
                        lines.forEach((t, i) => {
                            ctx.fillText(t, 0, startY + i * lineHeight);
                        });
                    }
                    ctx.restore();
                }
                else {
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    if (lines.length <= 1) {
                        ctx.fillText(categoryName, x, y);
                    }
                    else {
                        const total = lines.length * lineHeight;
                        const startY = y - total / 2 + lineHeight / 2;
                        lines.forEach((t, i) => {
                            ctx.fillText(t, x, startY + i * lineHeight);
                        });
                    }
                }
            }
        });
        ctx.restore();
    }
    if (direction === 'vertical' && yAxisConfig.show !== false && yAxisConfig.name) {
        const nameStyle = yAxisConfig.nameTextStyle || {};
        ctx.save();
        ctx.fillStyle = nameStyle.color || textColor;
        ctx.font = buildFontString(nameStyle, nameStyle.fontSize || 12, nameStyle.fontFamily || 'Arial');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const titleX = padding.left;
        const titleY = padding.top - (nameStyle.margin || 8);
        ctx.translate(titleX, titleY);
        ctx.fillText(yAxisConfig.name, 0, 0);
        ctx.restore();
    }
    if (direction === 'vertical' && xAxisConfig.show !== false && xAxisConfig.name) {
        const nameStyle = xAxisConfig.nameTextStyle || {};
        ctx.save();
        ctx.fillStyle = nameStyle.color || textColor;
        ctx.font = buildFontString(nameStyle, nameStyle.fontSize || 12, nameStyle.fontFamily || 'Arial');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const titleX = padding.left + chartWidth + (nameStyle.margin || 8);
        const titleY = padding.top + chartHeight;
        ctx.fillText(xAxisConfig.name, titleX, titleY);
        ctx.restore();
    }
    if (direction === 'horizontal' && xAxisConfig.show !== false && xAxisConfig.name) {
        const nameStyle = xAxisConfig.nameTextStyle || {};
        ctx.save();
        ctx.fillStyle = nameStyle.color || textColor;
        ctx.font = buildFontString(nameStyle, nameStyle.fontSize || 12, nameStyle.fontFamily || 'Arial');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const titleX = padding.left + chartWidth / 2;
        const titleY = padding.top + chartHeight + (nameStyle.margin || 8);
        ctx.fillText(xAxisConfig.name, titleX, titleY);
        ctx.restore();
    }
    if (direction === 'horizontal' && yAxisConfig.show !== false && yAxisConfig.name) {
        const nameStyle = yAxisConfig.nameTextStyle || {};
        ctx.save();
        ctx.fillStyle = nameStyle.color || textColor;
        ctx.font = buildFontString(nameStyle, nameStyle.fontSize || 12, nameStyle.fontFamily || 'Arial');
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const titleX = padding.left - (nameStyle.margin || 8);
        const titleY = padding.top + chartHeight / 2;
        ctx.translate(titleX, titleY);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(yAxisConfig.name, 0, 0);
        ctx.restore();
    }
};
