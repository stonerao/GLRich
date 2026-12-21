import { useState, type ReactNode } from 'react';
import { FieldRow, InlineColorPicker, NumericField, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../Fields';
import { PaletteEditor } from '../../SeriesEditor';
import { number, select, toggle } from '../../schema';
import { basicAnimationOptions, basicTitleFields, basicTooltipFields } from './fields';
import { readBasicConfig, readTopNMode, setBasicTopN, syncBasicAnimation, syncBasicColors, syncBasicPalette, syncBasicSmooth, syncBasicTitle, syncBasicTooltip } from './model';

export function BasicSettings({ option, edit, showTopN = true, onAnimationChange, children, paletteFallback, preservePaletteFallback = false, preserveCustomLineColors = false }: { option: DataRecord; edit: EditOption; showTopN?: boolean; onAnimationChange?: () => void; children?: ReactNode; paletteFallback?: unknown[]; preservePaletteFallback?: boolean; preserveCustomLineColors?: boolean }) {
    const config = readBasicConfig(option, paletteFallback), displayed = { ...option, mixed25D: config }, colors = record(config.colors), title = record(config.title);
    const [topN, setTopN] = useState(() => readTopNMode(config));
    const custom = typeof config.topNValue === 'number' || config.topNValue === null ? config.topNValue : 5;
    const update = (sync?: (draft: DataRecord) => void, paletteEdit = false): EditOption => change => edit(draft => {
        const original = record(record(draft.mixed25D).colors), auxiliary = original.auxiliary, hadAuxiliary = Object.hasOwn(original, 'auxiliary');
        draft.mixed25D = readBasicConfig(draft, paletteFallback); change(draft); sync?.(draft);
        if (preservePaletteFallback && !paletteEdit && !(Array.isArray(auxiliary) && auxiliary.length)) {
            const next = record(record(draft.mixed25D).colors);
            if (hadAuxiliary) next.auxiliary = auxiliary; else delete next.auxiliary;
        }
    });
    const titleEdit = update(syncBasicTitle), tooltipEdit = update(syncBasicTooltip), colorEdit = update(draft => syncBasicColors(draft, colors));
    const animationEdit: EditOption = change => { update(syncBasicAnimation)(change); onAnimationChange?.(); };
    const setTop = (mode: string, value: number | null) => update()(draft => setBasicTopN(draft, mode, value));
    const arrayPadding = Array.isArray(record(config.tooltip).padding);
    return <>
        <ChartSection title="色系"><div className="chart-config-fields">{([['selected', '选中色'], ['text', '文字色'], ['line', '线条色']] as const).map(([key, label]) => <FieldRow key={key} label={label}><InlineColorPicker label={'基础 ' + label} value={typeof colors[key] === 'string' ? colors[key] : null} showAlpha onValueChange={value => colorEdit(draft => { record(record(draft.mixed25D).colors)[key] = value; })} /></FieldRow>)}</div>
            <div role="group" aria-label="基础 辅助色"><PaletteEditor value={colors.auxiliary} minItems={1} addColor="#1890ff" onChange={value => update(draft => syncBasicPalette(draft, preserveCustomLineColors), true)(draft => { record(record(draft.mixed25D).colors).auxiliary = value; })} /></div>
        </ChartSection>
        <ChartSection title="基础标题"><ChartFields option={displayed} edit={titleEdit} prefix={['mixed25D', 'title']} fields={basicTitleFields} />
            <div className="chart-config-fields">{(title.position === 'left' || title.position === 'right') && <FieldRow label={title.position === 'left' ? '左边距' : '右边距'}><CommitInput label={'基础标题 ' + (title.position === 'left' ? '左边距' : '右边距')} value={title[String(title.position)]} onCommit={value => titleEdit(draft => { record(record(draft.mixed25D).title)[String(title.position)] = value; })} /></FieldRow>}
                <FieldRow label="上边距"><CommitInput label="基础标题 上边距" value={title.top} onCommit={value => titleEdit(draft => { record(record(draft.mixed25D).title).top = value; })} /></FieldRow>
            </div>
        </ChartSection>
        <ChartSection title="通用"><div className="chart-config-fields">{showTopN && <FieldRow label="TOP N"><Select label="基础 TOP N" value={topN} options={[{ value: 'none', label: '全部' }, { value: 'top3', label: 'Top 3' }, { value: 'top5', label: 'Top 5' }, { value: 'top10', label: 'Top 10' }, { value: 'custom', label: '自定义' }]} onValueChange={mode => { setTopN(mode); setTop(mode, custom); }} />
            {topN === 'custom' && <NumericField aria-label="基础 TOP N 自定义" value={custom} nullable min={1} max={100} onValueCommit={value => setTop('custom', value)} />}</FieldRow>}</div>
            <ChartFields option={displayed} edit={animationEdit} prefix={['mixed25D']} fields={[select('animation', '入场动画', basicAnimationOptions, 'cubic'), { ...number('animationDuration', '动画播放速率', 15, 1), nullable: true }]} />
            {(Array.isArray(option.series) ? option.series : [option.series]).some(value => record(value).type === 'line') && <ChartFields option={displayed} edit={update(syncBasicSmooth)} prefix={['mixed25D', 'line']} fields={[toggle('smooth', '平滑折线', false)]} />}
        </ChartSection>
        <ChartSection title="基础提示框"><ChartFields option={displayed} edit={tooltipEdit} prefix={['mixed25D', 'tooltip']} fields={basicTooltipFields.map(field => arrayPadding && field.path === 'padding' ? { ...field, kind: 'padding', nullable: undefined } : field)} /></ChartSection>
        {children}
    </>;
}
