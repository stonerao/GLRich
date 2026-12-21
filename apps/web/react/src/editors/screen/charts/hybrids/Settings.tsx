import { FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { PaletteEditor } from '../SeriesEditor';
import { number, select, toggle, unit } from '../schema';
import { hybridModes } from '../analysis/kinds';
import { draftBiSource } from '../analysis/query/draft-source';
import { switchHybridMode } from './mode';

export function HybridModeSettings({ componentKey, option, edit, disabled }: { componentKey: string; option: DataRecord; edit: EditOption; disabled?: boolean }) {
    const modes = hybridModes[componentKey];
    if (!Object.hasOwn(hybridModes, componentKey)) return null;
    return <ChartSection title="数据模式"><FieldRow label="图表数据结构"><Select label="图表数据模式" value={String(option.analysisMode || 'legacy')} options={modes} disabled={disabled} onValueChange={value => edit(draft => switchHybridMode(draft, componentKey, value))} /></FieldRow><p className="muted">不同模式按各自字段读取。示例与待接入状态在分析设置中选择。</p>{componentKey === 'BarLine' && option.analysisMode !== 'pareto' && draftBiSource(option)?.local && <p role="status" className="muted">切换前的数据和来源保存在草稿中。切回帕累托模式后，可在“数据与查询”中恢复。</p>}</ChartSection>;
}

export function HybridLegacySettings({ componentKey, option, edit }: { componentKey: string; option: DataRecord; edit: EditOption }) {
    if (componentKey !== 'Heatmap') return null;
    return <ChartSection title="热力色标"><ChartFields option={option} edit={edit} prefix={['visualMap']} fields={[
        toggle('show', '显示色标'), number('min', '色标下限', 0), number('max', '色标上限', 10), toggle('calculable', '允许调整范围'), toggle('inverse', '反转映射', false), toggle('realtime', '拖拽时实时更新'),
        select('orient', '色标方向', [['horizontal', '横向'], ['vertical', '纵向']], 'horizontal'), unit('left', '色标横向位置', 'center'), unit('top', '色标纵向位置'), unit('bottom', '色标底部位置'), number('itemWidth', '色标宽度', 20, 1), number('itemHeight', '色标长度', 140, 1)
    ]} /><PaletteEditor solidOnly value={record(record(option.visualMap).inRange).color} onChange={color => edit(draft => { draft.visualMap = { ...record(draft.visualMap), inRange: { ...record(record(draft.visualMap).inRange), color } }; })} /></ChartSection>;
}
