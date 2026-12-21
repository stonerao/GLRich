import { Button, Select } from '@w3d/ui';
import { boxPlotLabels, boxPlotObservedSelection, boxPlotSelection } from './boxplot';
import type { BIBoxPlotResult, BIQuerySelection } from './model';

export function BoxPlotGroups({ result, selection, interactive, onSelect }: { result: BIBoxPlotResult; selection: BIQuerySelection | null; interactive: boolean; onSelect: (value: ReturnType<typeof boxPlotSelection>, detail: boolean) => void }) {
    const labels = boxPlotLabels(result), { group: selected, pointIndex } = boxPlotObservedSelection(result, selection);
    return <div className="chart-query-controls">
        <Select label="箱线图分组选择" placeholder="全部分组" value={selected ? String(selected.groupIndex) : ''} disabled={!interactive}
            options={[{ value: '', label: '全部分组' }, ...result.groups.map((group, index) => ({ value: String(group.groupIndex), label: labels[index] + ' · 有效 ' + group.valid + '/' + group.rows + ' · 离群 ' + group.outlierCount }))]}
            onValueChange={value => onSelect(value === '' ? null : boxPlotSelection(result, Number(value)), false)} />
        {result.points.length > 0 && <Select label="箱线图离群数值选择" placeholder="选择离群数值" value={pointIndex < 0 ? '' : String(pointIndex)} disabled={!interactive}
            options={[{ value: '', label: '选择离群数值' }, ...result.points.map((point, index) => ({ value: String(index), label: labels[result.groups.findIndex(group => group.groupIndex === point.groupIndex)] + ' · ' + point.nativeValue + ' · ' + point.count + ' 条' }))]}
            onValueChange={value => { const point = value === '' ? undefined : result.points[Number(value)]; onSelect(point ? boxPlotSelection(result, point.groupIndex, point) : null, false); }} />}
        <Button disabled={!interactive || !selected?.outlierCount} onClick={() => { if (selected) onSelect(boxPlotSelection(result, selected.groupIndex, undefined, true), true); }}>查看组内离群</Button>
        <span className="chart-analysis-meta">Type 7 线性插值 · 1.5 IQR；离群不等于故障</span>
        {result.totalOutliers > 0 && <span className="chart-analysis-meta" role="status">展示 {result.points.length} 个不同离群数值，覆盖 {result.shownOutliers}/{result.totalOutliers} 条离群记录{result.truncated ? '；其余请选组查看明细' : '（同值合并）'}</span>}
    </div>;
}
