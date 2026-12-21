import { record, type DataRecord } from '@w3d/screen-core';
import { option as defaults } from '../../components/Informations/Mores/VideoWall/defaults';
import { sourceMode } from '../../data/request';

export function videoOptions(raw: DataRecord, request?: unknown): DataRecord {
    const hasSource = raw.dataset != null || raw.sourceMode === 'industrial' || sourceMode(request) !== 0;
    return {
        ...defaults,
        ...raw,
        dataMode: Object.hasOwn(raw, 'dataMode') ? raw.dataMode : hasSource ? 'bound' : defaults.dataMode,
        fields: { ...defaults.fields, ...record(raw.fields) },
        playback: { ...defaults.playback, ...record(raw.playback) }
    };
}
