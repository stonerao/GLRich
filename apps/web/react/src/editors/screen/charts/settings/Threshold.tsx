import { Button } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { color, lineTypes, number, select, text, toggle } from '../schema';

export const createThresholdLine = (axis: 'x' | 'y') => ({ value: 100, name: '', color: '#ff4d4f', width: 2, type: 'dashed', axis, label: { show: false, position: 'end' } });
export function readThresholdLines(optionData: DataRecord, axis: 'x' | 'y' = 'y'): DataRecord & { lines: DataRecord[] } {
    const source: DataRecord = optionData.thresholdLine ? record(optionData.thresholdLine) : { show: false, lines: [createThresholdLine(axis)] };
    const lines = (Array.isArray(source.lines) ? source.lines : []).map(value => {
        const line = record(value);
        return { ...line, axis: line.axis || axis, label: line.label || { show: false, position: 'end' } };
    });
    return { ...source, lines };
}
export function ThresholdLineSettings({ optionData, edit, axis = 'y' }: { optionData: DataRecord; edit: EditOption; axis?: 'x' | 'y' }) {
    const config = readThresholdLines(optionData, axis), displayed = { ...optionData, thresholdLine: config };
    const update: EditOption = change => edit(draft => { draft.thresholdLine = readThresholdLines(draft, axis); change(draft); });
    return <ChartSection title="阈值线"><ChartFields option={displayed} edit={update} prefix={['thresholdLine']} fields={[toggle('show', '显示阈值线', false)]} />
        {!!config.show && <>
            {config.lines.map((line, index) => <div key={index} className="chart-threshold-item"><ChartFields option={displayed} edit={update} prefix={['thresholdLine', 'lines', index]} fields={[
                text('name', '阈值名称'), { ...number('value', '阈值', 100), nullable: true }, select('axis', '参考轴', [['x', 'X 轴'], ['y', 'Y 轴']], axis),
                color('color', '阈值颜色', '#ff4d4f'), { ...number('width', '线宽', 2, 1, 10), nullable: true }, select('type', '线型', lineTypes, 'dashed'), toggle('label.show', '显示阈值标签', false),
                ...record(line.label).show ? [select('label.position', '标签位置', [['start', '起点'], ['middle', '中间'], ['end', '终点']], 'end')] : []
            ]} /><Button variant="ghost" aria-label={'删除阈值线 ' + (index + 1)} disabled={config.lines.length <= 1} onClick={() => update(draft => { const current = readThresholdLines(draft, axis); draft.thresholdLine = { ...current, lines: current.lines.filter((_, at) => at !== index) }; })}>删除阈值线</Button></div>)}
            <Button onClick={() => update(draft => { const current = readThresholdLines(draft, axis); draft.thresholdLine = { ...current, lines: [...current.lines, createThresholdLine(axis)] }; })}>添加阈值线</Button>
        </>}
    </ChartSection>;
}
