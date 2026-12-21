export const labelAnchors = { person: 2.1, vehicle: 4.2, device: 6, drone: 1.95, robot: 1.8, cluster: 2.1 };

export function labelContent(item) {
    let rows;
    let note;
    if (item.type === 'person') {
        rows = [['工种', item.role], [item.offline ? '末次区域' : '所在区域', item.area]];
        note = '定位在线';
    } else if (item.type === 'vehicle') {
        rows = [['驾驶员', item.driver], ['运输路线', item.route.name]];
        note = `${(item.speed * 3.6).toFixed(1)} km/h · ${item.loaded ? `载料 ${item.capacity} t` : '空载'}`;
    } else if (item.type === 'device') {
        const metrics = [...item.metrics].sort((a, b) => Number(Boolean(item.issue) && item.issue.includes(b.name)) - Number(Boolean(item.issue) && item.issue.includes(a.name)));
        rows = metrics.slice(0, 2).map((metric) => [
            metric.name.replace(/^代表测点/, ''),
            `${item.offline || metric.value === null ? '—' : metric.value} ${metric.unit}`.trim()
        ]);
        note = item.granularity;
    } else if (item.type === 'cluster') {
        rows = [['区域人数', `${item.count} 人`], ['异常 / 离线', `${item.issues} / ${item.disconnected}`]];
        note = '点击展开区域人员';
    } else {
        rows = [['巡视路线', item.route.name], ['巡视目标', item.inspectionTarget.name]];
        note = `${item.battery}% 电量 · ${Math.round(item.progress * 100)}% ${item.returning ? '返回进度' : '任务进度'}`;
    }
    if (item.offline) note = item.type === 'device' ? '测点离线 · 当前数值不可用' : '离线 · 保留最后有效位置';
    else if (item.issue) note = item.issue;
    return { rows, note, status: item.offline ? '离线' : item.issue ? '异常' : item.status };
}
