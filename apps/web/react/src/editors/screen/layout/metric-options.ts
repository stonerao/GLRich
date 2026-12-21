import { record, type DataRecord } from '@w3d/screen-core';
import { option as defaults } from '../components/Basics/Layout/ScreenMetricValue/defaults';

export function metricOptions(option: DataRecord): DataRecord {
    return { ...defaults, ...option, dataset: option.dataset, filterFields: record(option.filterFields), metricContract: record(option.metricContract) };
}
