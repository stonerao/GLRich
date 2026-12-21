import { record, type DataRecord } from '@w3d/screen-core';

export function httpDefaults(request: DataRecord, global: DataRecord) {
    const overrides = request.requestHttpDefaults;
    const defaults = record(overrides);
    return {
        origin: String(overrides === undefined ? global.requestOriginUrl || '' : defaults.origin || ''),
        headers: record(overrides === undefined ? record(global.requestParams).Header : defaults.headers)
    };
}
