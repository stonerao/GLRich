import { labelContent } from './content.js';
export const operationLabelSize = { width: 208, height: 96 };
export const compactLabelSize = { width: 180, height: 30 };
const palette = { background: '#061d28', border: '#356275', text: '#effaff', muted: '#aacbda', selected: '#64e8ea', offline: '#a8b8c4', warning: '#ffb454' };
export function drawOperationCard(canvas, item, selected) {
    const { rows, note, status } = labelContent(item);
    const color = item.offline ? palette.offline : item.issue ? palette.warning : item.color;
    const context = canvas.getContext('2d');
    const { width, height } = context.canvas;
    context.clearRect(0, 0, width, height);
    if (!selected) {
        context.save();
        context.scale(width / compactLabelSize.width, height / compactLabelSize.height);
        context.fillStyle = palette.background;
        context.fillRect(0, 0, compactLabelSize.width, compactLabelSize.height);
        context.fillStyle = color;
        context.fillRect(0, 0, 3, compactLabelSize.height);
        context.font = '11px Microsoft YaHei';
        const badge = item.type === 'cluster' ? `${item.count} 人` : status;
        const badgeWidth = context.measureText(badge).width;
        context.fillText(badge, compactLabelSize.width - badgeWidth - 8, 19);
        context.font = '600 12px Microsoft YaHei';
        context.fillStyle = palette.text;
        context.fillText(item.name, 10, 19, compactLabelSize.width - badgeWidth - 28);
        context.restore();
        return;
    }
    context.fillStyle = palette.background;
    context.fillRect(1, 1, width - 2, height - 2);
    context.strokeStyle = selected ? palette.selected : palette.border;
    context.lineWidth = selected ? 3 : 2;
    context.strokeRect(2, 2, width - 4, height - 4);
    context.fillStyle = color;
    context.fillRect(2, 2, 5, height - 4);
    context.font = '24px Microsoft YaHei';
    const badgeWidth = context.measureText(status).width + 24;
    context.fillStyle = `${color}26`;
    context.fillRect(width - badgeWidth - 20, 16, badgeWidth, 36);
    context.fillStyle = color;
    context.fillText(status, width - badgeWidth - 8, 42);
    context.font = '600 32px Microsoft YaHei';
    context.fillStyle = palette.text;
    context.fillText(item.name, 24, 43, width - badgeWidth - 64);
    context.font = '24px Microsoft YaHei';
    rows.forEach(([name, value], index) => {
        context.fillStyle = palette.muted;
        context.fillText(name, 24, 88 + index * 36, 128);
        context.fillStyle = palette.text;
        context.fillText(value, 168, 88 + index * 36, width - 192);
    });
    context.font = '22px Microsoft YaHei';
    context.fillStyle = color;
    context.fillText(note, 24, 168, width - 48);
}
