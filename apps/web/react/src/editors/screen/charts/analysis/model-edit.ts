import { modelFieldName, type DataRecord } from '@w3d/screen-core';

export function analysisFieldKey(dataset: unknown, aliases: DataRecord, enabled: boolean, field: string, has: (name: string) => boolean) {
    const alias = enabled && typeof aliases[field] === 'string' && aliases[field] ? aliases[field] as string : field;
    return enabled ? modelFieldName(dataset, field, alias, has) : field;
}

export function finishAnalysisDataEdit(draft: DataRecord, sample: boolean) {
    draft.dataMode = sample ? 'sample' : 'bound';
    if (sample) draft.analysisSourcePaused = true;
    else delete draft.analysisSourcePaused;
}
