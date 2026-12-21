import { buildFontString } from './utils';
export interface MarkLineItem {
    show?: boolean;
    name?: string;
    value: number;
    lineStyle?: {
        color?: string;
        width?: number;
        type?: 'solid' | 'dashed' | 'dotted';
    };
    label?: {
        show?: boolean;
        position?: 'start' | 'middle' | 'end';
        color?: string;
        fontSize?: number;
        formatter?: string;
    };
}
export interface BindMarkLineOptions {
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
    markLines: MarkLineItem[];
    getValueRatio: (value: number) => number;
    textColor: string;
}
export const bindMarkLine = (options: BindMarkLineOptions) => {
    const { ctx, direction, padding, chartWidth, chartHeight, markLines, getValueRatio } = options;
    if (!Array.isArray(markLines) || markLines.length === 0)
        return;
    markLines.forEach((item) => {
        if (item.show === false)
            return;
        if (typeof item.value !== 'number' || !Number.isFinite(item.value))
            return;
        const ratio = getValueRatio(item.value);
        if (ratio < 0 || ratio > 1)
            return;
        const lineStyle = item.lineStyle || {};
        const lineColor = lineStyle.color || '#ff4d4f';
        const lineWidth = lineStyle.width || 2;
        const lineType = lineStyle.type || 'dashed';
        const label = item.label || {};
        const showLabel = label.show !== false;
        const labelPosition = label.position || 'end';
        const labelColor = label.color || lineColor;
        const labelFontSize = label.fontSize || 12;
        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = lineWidth;
        if (lineType === 'dashed') {
            ctx.setLineDash([6, 4]);
        }
        else if (lineType === 'dotted') {
            ctx.setLineDash([2, 3]);
        }
        else {
            ctx.setLineDash([]);
        }
        ctx.beginPath();
        if (direction === 'vertical') {
            const y = padding.top + chartHeight * (1 - ratio);
            ctx.moveTo(padding.left, y);
            ctx.lineTo(padding.left + chartWidth, y);
        }
        else {
            const x = padding.left + chartWidth * ratio;
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, padding.top + chartHeight);
        }
        ctx.stroke();
        if (showLabel) {
            const formatter = label.formatter || '{name}: {value}';
            const labelText = formatter
                .replace('{name}', item.name || '阈值')
                .replace('{value}', item.value.toString());
            ctx.fillStyle = labelColor;
            ctx.font = buildFontString({ fontSize: labelFontSize }, labelFontSize, 'Arial');
            if (direction === 'vertical') {
                const y = padding.top + chartHeight * (1 - ratio);
                let x: number;
                if (labelPosition === 'start') {
                    ctx.textAlign = 'left';
                    x = padding.left + 5;
                }
                else if (labelPosition === 'middle') {
                    ctx.textAlign = 'center';
                    x = padding.left + chartWidth / 2;
                }
                else {
                    ctx.textAlign = 'right';
                    x = padding.left + chartWidth - 5;
                }
                ctx.textBaseline = 'bottom';
                ctx.fillText(labelText, x, y - 3);
            }
            else {
                const x = padding.left + chartWidth * ratio;
                let y: number;
                if (labelPosition === 'start') {
                    ctx.textBaseline = 'top';
                    y = padding.top + 5;
                }
                else if (labelPosition === 'middle') {
                    ctx.textBaseline = 'middle';
                    y = padding.top + chartHeight / 2;
                }
                else {
                    ctx.textBaseline = 'bottom';
                    y = padding.top + chartHeight - 5;
                }
                ctx.textAlign = 'left';
                ctx.save();
                ctx.translate(x + 5, y);
                ctx.rotate(-Math.PI / 2);
                ctx.fillText(labelText, 0, 0);
                ctx.restore();
            }
        }
        ctx.restore();
    });
};
