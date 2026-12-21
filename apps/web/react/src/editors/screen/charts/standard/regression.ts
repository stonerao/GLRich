export function logarithmicFit(points: [number, number][]): { rows: [number, number, string][]; warning: string } {
    if (points.length < 2 || !points.some(([x]) => x !== points[0][0])) return { rows: [], warning: '对数回归需要至少两个不同的正数 X，当前仅显示观测点。' };
    const anchor = points[0][0];
    const relativeLog = (x: number) => {
        const relative = (x - anchor) / anchor;
        return Number.isFinite(relative) && relative > -1 ? Math.log1p(relative) : Math.log(x) - Math.log(anchor);
    };
    let scale = 0;
    for (const [, y] of points) scale = Math.max(scale, Math.abs(y));
    scale ||= 1;
    let count = 0, meanX = 0, meanY = 0, variance = 0, covariance = 0;
    for (const [x, y] of points) {
        const valueX = relativeLog(x), valueY = y / scale, dx = valueX - meanX, dy = valueY - meanY;
        count += 1; meanX += dx / count; meanY += dy / count;
        variance += dx * (valueX - meanX); covariance += dx * (valueY - meanY);
    }
    const slope = covariance / variance;
    if (!(variance > 0) || !Number.isFinite(slope)) return { rows: [], warning: '当前数据无法计算有效的对数回归，已保留观测点。' };
    const base = (meanY - slope * meanX) * scale, absoluteSlope = slope * scale;
    const format = (value: number) => String(Number(value.toPrecision(6)));
    const expression = Number.isFinite(base) && Number.isFinite(absoluteSlope)
        ? `y = ${format(base)} + ${format(absoluteSlope)} ln(x / ${anchor})` : '对数回归';
    const rows: [number, number, string][] = points.map(([x]) => [x, (meanY + slope * (relativeLog(x) - meanX)) * scale, '']);
    if (rows.some(([, y]) => !Number.isFinite(y))) return { rows: [], warning: '当前数据无法计算有效的对数回归，已保留观测点。' };
    rows.sort((a, b) => a[0] - b[0]); rows[rows.length - 1][2] = expression;
    return { rows, warning: '' };
}
