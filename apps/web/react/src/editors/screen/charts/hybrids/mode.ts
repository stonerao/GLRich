import { record, type DataRecord } from '@w3d/screen-core';
import { analysisDefaults } from '../analysis/defaults';
import { energyAnalysisDefaults } from '../analysis/energy/defaults';
import { graphFields } from './defaults';
import { componentAnalysisKind } from '../analysis/kinds';
import { pauseBiSource } from '../analysis/query/draft-source';

export function switchHybridMode(option: DataRecord, key: string, mode: string) {
    option.analysisMode = mode;
    if (mode !== 'pareto' && option.biQuery) pauseBiSource(option);
    const kind = componentAnalysisKind(key, option);
    if (!kind) return;
    const headings: Record<string, string> = { Graph: '实体关系', Heatmap: '业务热力矩阵', Sankey: '能源分配流向', BarLine: '能耗与费用趋势' };
    const defaults = { ...(['BarLine', 'Sankey'].includes(key) ? energyAnalysisDefaults : analysisDefaults), heading: headings[key] };
    // 旧工程不含分析字段；只在明确切换模式时补缺省，保留已有映射、数据和扩展字段。
    for (const [name, value] of Object.entries(defaults)) if (option[name] === undefined) option[name] = structuredClone(value);
    option.fields = { ...defaults.fields, ...record(option.fields) };
    option.filterFields = { ...defaults.filterFields, ...record(option.filterFields) };
    option.labels = { ...defaults.labels, ...record(option.labels) };
    if (key === 'Graph') {
        option.graphFields = { ...graphFields, ...record(option.graphFields) };
        option.graphLayout ??= 'circular'; option.graphDirection ??= 'both';
    }
}
