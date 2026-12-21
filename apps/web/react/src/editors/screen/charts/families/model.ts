import type { DataRecord } from '@w3d/screen-core';

export function nextRadius(radius: unknown, range: boolean) {
    const outer = Array.isArray(radius) ? radius[1] : radius;
    return range ? ['0%', outer ?? '70%'] : outer ?? '70%';
}

export function editSeriesDraft(draft: DataRecord, update: (draft: DataRecord) => void) {
    const single = !Array.isArray(draft.series);
    if (single) draft.series = draft.series ? [draft.series] : [];
    update(draft);
    if (single) draft.series = (draft.series as unknown[])[0];
}
