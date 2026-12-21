import { datasetRows, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { numeric } from '@w3d/screen-core/analysis';
import { visualDataMapping } from '../../data/access/fixed';

export type IndicatorTrend = 'up' | 'down' | 'none' | null;
interface NumericField { present: boolean; value: number | null }
export interface LegacyIndicatorInput {
    name: string; unit: string; value: number | null; previous: NumericField;
    absolute: NumericField; percent: NumericField; trend: IndicatorTrend; signature: string;
}
export interface LegacyIndicatorSnapshot {
    value: number | null; baseline: number | null; absoluteChange: number | null; percentChange: number | null; trend: IndicatorTrend;
}

function indicatorConfig(component: ScreenComponent) {
    return visualDataMapping(component.request) ?? record(record(component.request).dataModelConfig);
}
export function indicatorField(component: ScreenComponent, channel: string) {
    const config = indicatorConfig(component), mapping = record(config.encodeMapping)[channel];
    const field = String((Array.isArray(mapping) ? mapping[0] : mapping) || channel), alias = record(config.fieldAliasMap)[field];
    return { field, alias: typeof alias === 'string' ? alias : field };
}
function readField(component: ScreenComponent, row: DataRecord, channel: string) {
    const mapping = record(indicatorConfig(component).encodeMapping);
    if (!mapping[channel] && Object.values(mapping).some(value => (Array.isArray(value) ? value : [value]).includes(channel))) {
        return { present: false, value: undefined };
    }
    const { field, alias } = indicatorField(component, channel), key = modelFieldName(component.option.dataset, field, alias, name => Object.hasOwn(row, name));
    return { present: Object.hasOwn(row, key) && row[key] !== undefined, value: row[key] };
}
export function indicatorUnit(component: ScreenComponent) {
    const { field, alias } = indicatorField(component, 'value'), option = component.option;
    const config = indicatorConfig(component), metrics = record(config.fieldMapping).metrics;
    const legacy = record(record(option._metricCfgMap)[alias] ?? record(option._metricCfgMap)[field]);
    const metric = record(Array.isArray(metrics) ? metrics.find(item => [field, alias].includes(String(record(item).field ?? record(item).fieldName))) : null);
    return String([legacy.unit, metric.unit, record(metric.aggregation).unit, option.unit].find(value => value !== undefined && value !== null && String(value) !== '') ?? '');
}
export function legacyIndicatorInput(component: ScreenComponent, refreshedAt = ''): LegacyIndicatorInput {
    const option = component.option, row = datasetRows(option.dataset, true).rows[0] || {}, name = readField(component, row, 'name');
    const read = (key: string): NumericField => { const field = readField(component, row, key); return { present: field.present, value: numeric(field.value) }; };
    const sourceValue = read('value').value, override = Object.hasOwn(option, 'currentValue'), value = override ? numeric(option.currentValue) : sourceValue;
    const previous = read('previousValue'), changed = override && value !== sourceValue;
    const absolute = changed ? { present: false, value: null } : read('absoluteChange'), percent = changed ? { present: false, value: null } : read('percentChange');
    const trend = readField(component, row, 'trend').value;
    return {
        name: option.name !== undefined && option.name !== '默认标题' ? String(option.name) : String(name.value ?? option.name ?? '默认标题'),
        unit: indicatorUnit(component), value, previous, absolute, percent,
        trend: !changed && (trend === 'up' || trend === 'down' || trend === 'none') ? trend : null,
        signature: JSON.stringify([option.dataset, override, option.currentValue, refreshedAt])
    };
}
export function legacyIndicatorSnapshot(input: LegacyIndicatorInput, previous: number | null): LegacyIndicatorSnapshot {
    const baseline = input.previous.present ? input.previous.value : previous;
    const calculated = input.value === null || baseline === null ? null : input.value - baseline;
    const absoluteChange = input.absolute.present ? input.absolute.value : calculated;
    const percentChange = input.percent.present ? input.percent.value : calculated === null || baseline === 0 ? null : calculated / Math.abs(baseline!) * 100;
    const trend = input.value === null ? null : input.trend ?? (absoluteChange === null ? null : absoluteChange > 0 ? 'up' : absoluteChange < 0 ? 'down' : 'none');
    return { value: input.value, baseline, absoluteChange, percentChange, trend };
}
export function indicatorComparisonText(snapshot: LegacyIndicatorSnapshot, format: string) {
    const { absoluteChange: absolute, percentChange: percent } = snapshot, signed = (value: number) => (value >= 0 ? '+' : '') + value;
    return [format.includes('absolute') ? absolute === null ? '—' : signed(absolute) : '',
        format.includes('percent') ? percent === null ? snapshot.baseline === 0 ? '（基期为0）' : '（—）' : '(' + (percent >= 0 ? '+' : '') + percent.toFixed(2) + '%)' : ''].join('');
}
export function sparklinePath(values: (number | null)[]) {
    const known = values.filter((value): value is number => value !== null);
    if (known.length < 2) return '';
    const min = Math.min(...known), span = Math.max(...known) - min || 1;
    let continuous = false;
    return values.map((value, index) => {
        if (value === null) { continuous = false; return ''; }
        const command = continuous ? 'L' : 'M'; continuous = true;
        return `${command}${index / Math.max(1, values.length - 1) * 240},${30 - (value - min) / span * 28}`;
    }).join(' ');
}
