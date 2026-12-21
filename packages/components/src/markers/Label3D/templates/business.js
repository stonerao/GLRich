const palette = { normal: '#68d391', selected: '#63b3ed', warning: '#f6ad55', muted: '#a8d8ff' };

export function businessCanvas(entity, metric, effect, selected) {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 228;
    const ctx = canvas.getContext('2d');
    const warning = Boolean(entity.issue) || entity.inspectionState === '发现问题';
    const color = warning ? palette.warning : selected ? palette.selected : palette.normal;
    ctx.beginPath();
    ctx.moveTo(16, 1);
    ctx.lineTo(583, 1);
    ctx.lineTo(599, 17);
    ctx.lineTo(599, 210);
    ctx.lineTo(583, 227);
    ctx.lineTo(1, 227);
    ctx.lineTo(1, 17);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4, 29, 43, 0.94)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#a8d8ff' : '#386479';
    ctx.lineWidth = selected ? 4 : 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(22, 218, 554, 4);
    ctx.beginPath();
    ctx.arc(30, 41, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#effaff';
    ctx.font = '46px youshebiaoti, Microsoft YaHei';
    ctx.fillText(entity.name, 52, 54, 516);
    ctx.strokeStyle = '#28536b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(26, 74);
    ctx.lineTo(574, 74);
    ctx.stroke();
    let value = metric?.value ?? '—';
    let unit = metric?.unit || '';
    let caption = metric?.name || entity.area || '场景对象';
    if (entity.clusterCount) {
        value = entity.clusterCount;
        unit = '路监控';
        caption = '点击展开区域点位';
    } else if (entity.cameraIndexCode) {
        value = entity.state === 'unknown' ? '离线' : '在线';
        caption = '模拟监控 · 点击播放';
    } else if (effect === 'tasks') {
        value = entity.taskCount;
        unit = '项待办';
        caption = entity.owner;
    } else if (effect === 'inspection') {
        value = entity.inspectionState;
        caption = entity.owner;
    }
    ctx.font = `${typeof value === 'number' ? 52 : 44}px youshebiaoti, Microsoft YaHei`;
    ctx.fillStyle = warning ? palette.warning : '#00f7ee';
    const text = String(value);
    ctx.fillText(text, 28, 142, 390);
    const valueWidth = Math.min(390, ctx.measureText(text).width);
    ctx.font = '24px Microsoft YaHei';
    ctx.fillStyle = palette.muted;
    ctx.fillText(unit, 40 + valueWidth, 140, 130);
    ctx.font = '22px Microsoft YaHei';
    ctx.fillText(caption, 28, 184, 380);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    const state = warning
        ? '异常'
        : entity.state === 'unknown'
          ? '数据待更新'
          : entity.state === 'maintenance'
            ? '检修'
            : entity.state === 'stopped'
              ? '停机'
              : '演示';
    ctx.fillText(state, 570, 184, 160);
    return canvas;
}

