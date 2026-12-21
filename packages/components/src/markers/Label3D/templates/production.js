import { formatProductionValue } from '@w3d/industrial/alumina';
export function drawProductionCard(canvas, content, data, width, height) {
    const context = canvas.getContext('2d');
    context.setTransform(2, 0, 0, 2, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = data ? 'rgba(4, 24, 35, 0.97)' : 'rgba(6, 29, 40, 0.94)';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = content.color;
    context.lineWidth = 1;
    context.strokeRect(0.5, 0.5, width - 1, height - 1);
    context.textBaseline = 'middle';
    if (data) {
        context.textAlign = 'left';
        context.fillStyle = content.color;
        context.font = '11px Microsoft YaHei';
        context.fillText(`当前步骤 ${String(data.index + 1).padStart(2, '0')} / 09${data.branch ? ' · 回用支路' : ''}`, 14, 17);
        context.fillStyle = '#edf7fa';
        context.font = 'bold 17px Microsoft YaHei';
        context.fillText(data.title, 14, 41, width - 28);
        context.font = '11px Microsoft YaHei';
        context.fillStyle = '#c2dde6';
        context.fillText(`输入  ${data.input}`, 14, 65, width - 28);
        context.fillText(`输出  ${data.output}`, 14, 84, width - 28);
        context.fillStyle = '#335561';
        context.fillRect(14, 99, width - 28, 1);
        data.metrics.slice(0, 2).forEach((metric, index) => {
            const x = 14 + index * 123;
            context.fillStyle = '#b5d1db';
            context.font = '10px Microsoft YaHei';
            context.fillText(metric.name, x, 114, 112);
            context.fillStyle = '#edf7fa';
            context.font = 'bold 16px Microsoft YaHei';
            context.fillText(`${formatProductionValue(metric)} ${metric.unit}`, x, 136, 112);
        });
        context.fillStyle = '#9ebecb';
        context.font = '9px Microsoft YaHei';
        context.fillText('本地演示 · 工序参考数据', 14, 155);
    } else {
        const number = content.number;
        context.textAlign = number ? 'left' : 'center';
        context.font = '11px Microsoft YaHei';
        context.fillStyle = '#d4f4f5';
        context.fillText(content.name, number ? 37 : width / 2, height / 2, width - (number ? 44 : 16));
        if (number) {
            context.fillStyle = content.color;
            context.fillRect(0, 0, 28, height);
            context.fillStyle = '#092a34';
            context.font = 'bold 12px Microsoft YaHei';
            context.textAlign = 'center';
            context.fillText(number, 14, height / 2);
        }
    }

}

