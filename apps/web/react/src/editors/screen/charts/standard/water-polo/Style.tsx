import { ColorField, FieldRow, NumericField, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { color, number, toggle } from '../../schema';
import { editSeriesDraft } from '../../families/model';
import { readWaterPoloStyle, readWaveGradient, setWaveGradient, waterPoloBackground } from './model';

export const waterPoloStyleFields = {
    outline: [color('outline.itemStyle.borderColor', '外圈颜色', '#1473dc'), number('outline.itemStyle.borderWidth', '外圈占比', 5, 1, 50), number('outline.borderDistance', '间隙', 5, 0, 50)],
    wave: [number('amplitude', '波浪高度', 5, 0, 100), number('waveCount', '波浪数量', 1, 1, 10)],
    rise: [{ ...number('animationDuration', '上升时间', 1000, 100, 10000), step: 100 }],
    period: [{ ...number('period', '动画执行时间', 2000, 500, 10000), step: 100 }]
};

export function WaterPoloStyle({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    if (!series.length) return <p role="status">暂无数据系列，请先配置数据。</p>;
    const first = readWaterPoloStyle(series[0]), displayed = { ...option, series: [first, ...series.slice(1)] }, wave = readWaveGradient(option);
    const editSeries: EditOption = update => edit(draft => editSeriesDraft(draft, next => { (next.series as unknown[])[0] = readWaterPoloStyle((next.series as unknown[])[0]); update(next); }));
    const setWave = (patch: DataRecord) => editSeries(draft => setWaveGradient(draft, patch));
    const prefix = ['series', 0];
    return <>
        <ChartSection title="外圈"><ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={[toggle('outline.show', '显示外圈')]} />
            {!!record(first.outline).show && <ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={waterPoloStyleFields.outline.map(field => ({ ...field, nullable: field.kind === 'number' }))} />}
        </ChartSection>
        <ChartSection title="波浪"><div className="chart-config-fields">
            <FieldRow label="波浪颜色"><Select label="波浪颜色模式" value={wave.enabled ? 'gradient' : 'solid'} options={[{ value: 'solid', label: '纯色' }, { value: 'gradient', label: '渐变填充' }]} onValueChange={value => setWave({ enabled: value === 'gradient' })} /></FieldRow>
            <FieldRow label="起始颜色"><ColorField label="波浪起始颜色" value={String(wave.startColor)} onValueChange={startColor => setWave({ startColor })} /></FieldRow>
            {!!wave.enabled && <><FieldRow label="结束颜色"><ColorField label="波浪结束颜色" value={String(wave.endColor)} onValueChange={endColor => setWave({ endColor })} /></FieldRow>
                <FieldRow label="渐变角度"><NumericField aria-label="波浪渐变角度" value={Number(wave.angle)} unit="°" onValueCommit={angle => setWave({ angle })} /></FieldRow></>}
        </div><ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={waterPoloStyleFields.wave.map(field => ({ ...field, nullable: true }))} /></ChartSection>
        <ChartSection title="动画"><ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={[toggle('waveAnimation', '上升动画')]} />
            {!!first.waveAnimation && <ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={waterPoloStyleFields.rise.map(field => ({ ...field, nullable: true }))} />}
            <ChartFields option={option} edit={edit} fields={[toggle('shakeAnimation', '晃动动画')]} />
            <ChartFields option={displayed} edit={editSeries} prefix={prefix} fields={waterPoloStyleFields.period.map(field => ({ ...field, nullable: true }))} />
            <ChartFields option={option} edit={edit} fields={[toggle('valueAnimation', '数值加载动画')]} />
        </ChartSection>
        <ChartSection title="背景"><div className="chart-config-fields"><FieldRow label="背景颜色"><ColorField label="水球背景颜色" value={waterPoloBackground(first)} onValueChange={value => editSeries(draft => {
            const item = record((draft.series as unknown[])[0]); item.backgroundStyle = { ...record(item.backgroundStyle), color: value };
            if (draft.innerGradient) draft.innerGradient = { ...record(draft.innerGradient), enabled: false, startColor: value };
        })} /></FieldRow></div><ChartFields option={option} edit={edit} fields={[color('overlapColor', '重合部分颜色', 'rgba(20,115,220,0.5)')]} /></ChartSection>
    </>;
}
