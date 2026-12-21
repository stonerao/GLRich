import { record, type DataRecord } from '@w3d/screen-core';
import { numberOf } from './data';

export function scatterVisualMaps(value: unknown, fields: string[], labels: string[], groups: { rows: unknown[][]; templateIndex: number }[], lineTemplateIndex: number) {
    if (!value || typeof value !== 'object') return { visualMap: undefined, warning: '' };
    const maps = Array.isArray(value) ? value.map(record) : [record(value)], mapped: DataRecord[] = [], warnings = new Set<string>();
    const hasRows = groups.some(group => group.rows.length);
    for (const visual of maps) {
        const raw = visual.dimension ?? 2;
        const dimension = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : fields.findIndex((field, index) => field && (field === raw || labels[index] === raw));
        if (!Number.isInteger(dimension) || dimension < 0 || dimension >= fields.length) {
            if (hasRows && visual.show !== false) warnings.add('视觉映射字段不可用，请选择 X、Y 或气泡大小。');
            continue;
        }
        if (!fields[dimension]) {
            if (hasRows && visual.show !== false) warnings.add('请先绑定气泡大小，或将视觉映射依据设为 X 或 Y。');
            continue;
        }
        if (!groups.some(group => group.rows.some(row => numberOf(row[dimension]) !== null))) {
            if (hasRows) warnings.add('视觉映射字段没有有效数值，已保留观测点。');
            continue;
        }
        const indices = visual.seriesIndex === undefined || visual.seriesIndex === null || visual.seriesIndex === 'all' ? null : (Array.isArray(visual.seriesIndex) ? visual.seriesIndex : [visual.seriesIndex]).map(Number);
        const targets = groups.flatMap((group, index) => !indices || indices.includes(group.templateIndex) ? [index] : []);
        if (dimension < 2 && lineTemplateIndex >= 0 && (!indices || indices.includes(lineTemplateIndex))) targets.push(groups.length);
        if (!targets.length) {
            if (visual.show !== false) warnings.add('视觉映射没有匹配的图表系列。');
            continue;
        }
        mapped.push({ ...visual, dimension, seriesIndex: targets });
    }
    return { visualMap: mapped.length ? Array.isArray(value) ? mapped : mapped[0] : undefined, warning: [...warnings].join(' ') };
}
