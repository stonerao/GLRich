import { record, writePath, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { CommitTextField, FieldRow, NumericField, Select } from '@w3d/ui';
import { StringListField } from '../charts/analysis/fields-ui';
import type { EditOption } from '../charts/Fields';
import { StructuredFields } from './Structured';
import { sourceMode } from '../data/request';
import { metricModelFields } from './metric-model';
import { metricDatasetRows } from './metric-data';

const aggregates = [
    { value: '', label: '不启用' }, { value: 'sum', label: '求和' }, { value: 'distinct', label: '实体去重' },
    { value: 'onlineRate', label: '最后状态在线率' }, { value: 'ratio', label: '总量比率' }, { value: 'difference', label: '总量偏差' },
    { value: 'latestSum', label: '实体最新快照合计' }, { value: 'capacityRatio', label: '最新容量占用率' }
];
const mappings = [['entity', '筛选实体字段'], ['label', '筛选名称字段'], ['category', '筛选分类字段'], ['status', '筛选状态字段'], ['time', '筛选时间字段'], ['start', '筛选开始字段'], ['end', '筛选结束字段'], ['record', '筛选记录字段']] as const;
const contractKeys = new Set(['ref', 'denominatorField', 'referenceField', 'sourceUnitField', 'scale']);
const mappingKeys = new Set(mappings.map(([key]) => key));

export interface MetricSuggestionSource { dataset: unknown; request: ScreenComponent['request']; response?: unknown; available: boolean; remote: boolean }

export function MetricAnalysisSettings({ option, component, source, edit, disabled }: { option: DataRecord; component: ScreenComponent; source?: MetricSuggestionSource; edit: EditOption; disabled?: boolean }) {
    const contract = record(option.metricContract), filterFields = record(option.filterFields), mode = String(option.filterAggregate ?? ''), options = [...aggregates];
    if (mode && !options.some(item => item.value === mode)) options.push({ value: mode, label: '当前：' + mode });
    const dataset = source ? source.available ? source.dataset : undefined : option.dataset;
    const request = source?.request ?? component.request, dataMode = source?.remote && source.available ? 'bound' : option.dataMode;
    const { dimensions, rows, headerCount } = metricDatasetRows(dataset, sourceMode(request) === 3 && dataMode !== 'sample');
    const inferredHeader = record(dataset).sourceHeader == null && headerCount > 0;
    const mapped = metricModelFields({ ...component, request, option: { ...option, dataset, dataMode } }, source?.response, rows), statusField = String(record(mapped.option.filterFields).status || '');
    const statuses = mapped.error || !statusField ? [] : [...new Set(rows.flatMap(row => {
        const value = row[statusField];
        return (typeof value === 'string' && value.trim().length > 0 || typeof value === 'number' && Number.isFinite(value) || typeof value === 'boolean') ? [String(value)] : [];
    }))];
    const set = (path: string, value: unknown) => edit(draft => writePath(draft, path.split('.'), value));
    const text = (path: string, label: string, value: unknown) => <FieldRow label={label}><CommitTextField label={label} value={value} onValueCommit={next => set(path, next)} /></FieldRow>;
    const list = (path: string, label: string, suggestions: string[], placeholder?: string) => <StringListField label={label} values={Array.isArray(option[path]) ? option[path] as string[] : []} suggestions={suggestions} placeholder={placeholder} onChange={value => set(path, value)} />;
    return <fieldset disabled={disabled} className="layout-metric-analysis">
        {source?.remote && !source.available && <p className="muted" role="status">读取到组件数据后显示字段和状态建议。</p>}
        {inferredHeader && <p className="muted" role="status">表格首行被识别为字段名；如果它是业务记录，请{source?.remote ? '在接口响应中' : '在数据内容中'}将 sourceHeader 设为 false。</p>}
        <details><summary>筛选统计</summary>
            <FieldRow label="统计规则"><Select label="统计规则" value={mode} options={options} onValueChange={value => set('filterAggregate', value)} /></FieldRow>
            {text('filterMeasureField', '求和／去重字段', option.filterMeasureField)}
            <FieldRow label="小数位（-1 自动）"><NumericField aria-label="小数位（-1 自动）" value={typeof option.valuePrecision === 'number' ? option.valuePrecision : -1} min={-1} max={8} step={1} precision={0} onValueCommit={value => set('valuePrecision', value)} /></FieldRow>
            {text('metricContract.ref', '指标语义标识', contract.ref)}
            {['ratio', 'capacityRatio'].includes(mode) && text('metricContract.denominatorField', '分母字段', contract.denominatorField)}
            {mode === 'difference' && text('metricContract.referenceField', '基准字段', contract.referenceField)}
            {mode === 'ratio' && <FieldRow label="比率倍数"><NumericField aria-label="比率倍数" value={typeof contract.scale === 'number' ? contract.scale : 1} onValueCommit={value => set('metricContract.scale', value)} /></FieldRow>}
            {mode && text('metricContract.sourceUnitField', '来源单位字段', contract.sourceUnitField)}
            {mode === 'onlineRate' && <>{list('filterKnownStates', '有效状态', statuses, '状态值')}{list('filterRunningStates', '在线状态', statuses, '状态值')}</>}
            <details><summary>其他指标口径字段</summary><StructuredFields label="指标口径" value={contract} hiddenKeys={contractKeys} disabled={disabled} change={value => set('metricContract', value)} /></details>
        </details>
        <details><summary>页面筛选映射</summary>
            {text('filterScope', '筛选联动组', option.filterScope)}
            {mappings.map(([key, label]) => <div key={key}>{text('filterFields.' + key, label, filterFields[key])}</div>)}
            {list('qualityFields', '缺测检查字段', dimensions)}
            <details><summary>其他筛选字段</summary><StructuredFields label="筛选字段" value={filterFields} hiddenKeys={mappingKeys} disabled={disabled} change={value => set('filterFields', value)} /></details>
        </details>
    </fieldset>;
}
