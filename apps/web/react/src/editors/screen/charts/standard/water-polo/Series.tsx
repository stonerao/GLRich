import { useRef, useState } from 'react';
import { Button, FieldRow, NumericField } from '@w3d/ui';
import type { ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { color, number, select, toggle, unit } from '../../schema';
import { editSeriesDraft } from '../../families/model';
import { scalarCell } from '../data';
import { readInnerGradient, syncWaterPoloInnerGradient } from './model';
import { prepareWaterPoloCurrent, waterPoloMaximum, waterPoloRatio } from './value';

export const waterPoloSeriesFields = [
    toggle('label.show', '显示标签'),
    select('label.position', '标签位置', [['inside', '居中'], ['top', '顶部'], ['bottom', '底部']], 'inside'),
    color('label.color', '字体颜色', '#bcd3eb'), number('label.fontSize', '字体大小', 24, 12, 100),
    select('label.fontWeight', '字体粗细', [['normal', '正常'], ['bold', '粗体'], ['bolder', '更粗'], ['lighter', '细体']], 'normal'),
    select('shape', '形状', [['circle', '圆形'], ['rect', '正方形'], ['roundRect', '带圆角的正方形'], ['triangle', '正三角形'], ['diamond', '菱形'], ['pin', '水滴'], ['arrow', '箭头']], 'circle')
];
export const waterPoloDisplayField = select('displayType', '显示类型', [['percent', '百分比'], ['value', '数值']], 'percent');

export function WaterPoloSeries({ component, edit, onBoundValueEdit }: { component: ScreenComponent; edit: EditOption; onBoundValueEdit?: () => void }) {
    const option = component.option, series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [], cell = scalarCell(component);
    const ratio = waterPoloRatio(component), actual = ratio === null ? null : Number((ratio * waterPoloMaximum(component)).toFixed(2));
    const [input, setInput] = useState<number | null | undefined>(), [error, setError] = useState('');
    const inputRef = useRef<HTMLInputElement>(null), current = input === undefined ? actual : input;
    const editSeries: EditOption = update => edit(draft => editSeriesDraft(draft, update));
    const inner = readInnerGradient(option), displayed = { ...option, series, innerGradient: inner };
    const editInner: EditOption = update => editSeries(draft => { draft.innerGradient = readInnerGradient(draft); update(draft); syncWaterPoloInnerGradient(draft); });
    const applyValue = () => {
        if (inputRef.current && (!inputRef.current.validity.valid || inputRef.current.getAttribute('aria-invalid') === 'true')) { setError('请输入有效的当前值。'); return; }
        if (current === null) return;
        try {
            const change = prepareWaterPoloCurrent(component, current);
            edit(change.update);
            if (change.requestDependent) onBoundValueEdit?.();
            setInput(undefined); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '设置当前值失败'); }
    };
    return <div role="group" aria-label="水球度量">
        <ChartSection title="数值"><ChartFields option={option} edit={edit} fields={[{ ...number('maxValue', '最大值', 100, 1), nullable: true }]} />
            <FieldRow label="当前值"><div className="chart-data-actions"><NumericField ref={inputRef} aria-label="水球当前值" value={current} nullable min={0} step={0.01} onValueCommit={value => { setInput(value); setError(''); }} />
                <Button disabled={!series.length || current === null || !cell.path} onClick={applyValue}>设置当前值</Button></div></FieldRow>
            <p className="muted">设置会更新当前组件的静态数值单元格，并保留其余记录与字段。数据源刷新时显示新的来源值。</p>
            {!cell.path && <p className="muted">当前数据没有可定位的数值单元格，请先在静态数据中配置数值字段。</p>}
            {error && <p role="alert">{error}</p>}
        </ChartSection>
        {!!series.length && <>
            <ChartSection title="标签"><ChartFields option={displayed} edit={editSeries} prefix={['series', 0]} fields={waterPoloSeriesFields.slice(0, 5).map(field => ({ ...field, nullable: field.kind === 'number' }))} />
                <ChartFields option={option} edit={edit} fields={[waterPoloDisplayField]} /></ChartSection>
            <ChartSection title="形状"><ChartFields option={displayed} edit={editSeries} prefix={['series', 0]} fields={waterPoloSeriesFields.slice(5)} /></ChartSection>
            <ChartSection title="内圈"><ChartFields option={displayed} edit={editInner} prefix={['innerGradient']} fields={[toggle('enabled', '启用渐变', false), color('startColor', '起始颜色', 'rgba(51, 66, 127, 0.7)'), ...inner.enabled ? [color('endColor', '结束颜色', '#2ca3e2'), number('angle', '渐变角度', 180)] : []]} /></ChartSection>
            <details><summary>扩展显示</summary><ChartFields option={displayed} edit={editSeries} prefix={['series', 0]} fields={[unit('radius', '半径', '90%'), unit('waveLength', '波长', '50%'), color('label.insideColor', '水内标签颜色', '#fff')]} /></details>
        </>}
    </div>;
}
