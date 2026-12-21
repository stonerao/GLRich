import { drawOperationCard } from './operations.js';
import { drawProductionCard } from './production.js';
import { businessCanvas } from './business.js';
import { labelAnchors } from './content.js';

export function labelPresentation(data, config, selectedId) {
    const content = data.content || {}, entity = { ...content.entity, name: content.entity?.name || data.label };
    const selected = selectedId === data.id || content.selected === true;
    let width, height, anchorOffset = config.anchorOffset, worldWidth;
    if (config.template === 'operations') { width = selected ? 208 : 180; height = selected ? 96 : 30; anchorOffset ||= labelAnchors[entity.type] || 0; }
    else if (config.template === 'productionName') { width = 148; height = 30; }
    else if (config.template === 'productionStep') { width = 264; height = 164; }
    else if (config.template === 'business') {
        width = 600; height = 228;
        worldWidth = entity.clusterCount ? 66 : entity.cameraIndexCode ? 30 : entity.kind === '工序' ? 108 : Math.min(82, Math.max(48, Math.max(...(entity.size || [96])) * 0.5));
        anchorOffset ||= entity.cameraIndexCode ? 13 : 26;
    } else if (config.template === 'checkpoint') { width = height = 96; worldWidth = 12; anchorOffset ||= 12; }
    return { content, entity, selected, width, height, worldWidth, anchorOffset, priority: selected ? 3 : entity.issue ? 2 : entity.offline ? 1 : config.priority || 0 };
}

export function createTemplateCanvas(data, config, presentation) {
    const { content, entity, selected, width, height } = presentation;
    if (config.template === 'text') return null;
    if (config.template === 'business') return { canvas: businessCanvas(entity, content.metric, content.effect, selected), width, height };
    const canvas = document.createElement('canvas');
    const ratio = config.template === 'checkpoint' ? 1 : 2;
    canvas.width = width * ratio; canvas.height = height * ratio;
    if (config.template === 'operations') {
        // 源运行卡始终使用 416×192 画布，紧凑态只改变绘制比例和 CSS 尺寸。
        canvas.width = 416; canvas.height = 192;
        drawOperationCard(canvas, { ...entity, color: entity.color || config.borderColor }, selected);
    } else if (config.template === 'checkpoint') {
        const context = canvas.getContext('2d');
        context.beginPath(); context.arc(48, 48, 42, 0, Math.PI * 2); context.fillStyle = '#082c42'; context.fill();
        context.lineWidth = 3; context.strokeStyle = '#63b3ed'; context.stroke(); context.fillStyle = '#effaff';
        context.font = '48px youshebiaoti, Microsoft YaHei'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText(String(content.number ?? data.label), 48, 50);
    } else {
        if (config.template === 'productionStep' && !content.step) throw new Error(`生产步骤标签缺少 content.step: ${data.id}`);
        drawProductionCard(canvas, { name: data.label, color: content.color || config.borderColor, number: content.number || '' }, config.template === 'productionStep' ? content.step : null, width, height);
    }
    return { canvas, width, height };
}
