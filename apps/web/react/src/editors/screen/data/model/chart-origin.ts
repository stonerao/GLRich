const origins = new WeakMap<object, string>();
const pointOrigins = new WeakMap<object, { row: unknown; dataIndex: number }[][]>();

export function markChartRowOrigin(option: object, field: string) {
    origins.set(option, field);
}

export function transferChartRowOrigin(source: object, target: object) {
    const field = origins.get(source);
    if (field) origins.set(target, field);
    const points = pointOrigins.get(source);
    if (points) pointOrigins.set(target, points);
}

export function markChartPointOrigins(option: object, points: { row: unknown; dataIndex: number }[][]) {
    pointOrigins.set(option, points);
}

export function originalChartPoint(option: object, seriesIndex: unknown, dataIndex: unknown) {
    if (!Number.isInteger(seriesIndex) || !Number.isInteger(dataIndex)) return undefined;
    return pointOrigins.get(option)?.[seriesIndex as number]?.[dataIndex as number];
}

export function originalChartRow(option: object, value: unknown): unknown {
    const field = origins.get(option);
    return field && value !== null && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, field)
        ? (value as Record<string, unknown>)[field] : value;
}
