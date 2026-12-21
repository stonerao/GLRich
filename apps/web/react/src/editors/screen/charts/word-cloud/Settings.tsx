import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { FieldRow, NumericField, Select } from '@w3d/ui';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { PaletteEditor } from '../SeriesEditor';
import { color, fontWeights, number, select, text, toggle } from '../schema';
import { ShapeEnumList } from '../../components/Informations/Mores/WordCloud/defaults';

export function WordCloudSettings({ option, edit, palette }: { option: DataRecord; edit: EditOption; palette: unknown }) {
    const first = record(Array.isArray(option.series) ? option.series[0] : null), range = Array.isArray(first.sizeRange) ? first.sizeRange : [12, 60];
    return <><ChartSection title="形状与布局"><ChartFields option={option} edit={edit} prefix={['series', 0]} fields={[select('shape', '词云形状', ShapeEnumList.map(item => [item.value, item.label]), 'circle'), toggle('drawOutOfBound', '允许出边', false)]} />
        {(['width', 'height'] as const).map((key, index) => <FieldRow key={key} label={index ? '词云高度' : '词云宽度'}><NumericField aria-label={index ? '词云高度百分比' : '词云宽度百分比'} value={parseFloat(String(first[key] ?? (index ? '80%' : '70%')))} min={0} max={100} unit="%" onValueCommit={value => edit(draft => writePath(draft, ['series', 0, key], value + '%'))} /></FieldRow>)}</ChartSection>
        <ChartSection title="文字样式">{['最小字号', '最大字号'].map((label, index) => <FieldRow label={label} key={label}><NumericField aria-label={'词云' + label} value={Number(range[index])} min={index ? Number(range[0]) : 6} max={index ? 100 : Number(range[1])} onValueCommit={value => edit(draft => writePath(draft, ['series', 0, 'sizeRange', index], value))} /></FieldRow>)}<ChartFields option={option} edit={edit} prefix={['series', 0]} fields={[number('gridSize', '网格大小', 8, 1, 50), text('textStyle.fontFamily', '字体', 'sans-serif'), select('textStyle.fontWeight', '字重', fontWeights, 'bold')]} />
            <FieldRow label="旋转步长"><Select label="词云旋转步长" value={String(first.rotationStep ?? 0)} options={[...new Set([0, 15, 30, 45, Number(first.rotationStep ?? 0)])].map(value => ({ value: String(value), label: value + '°' }))} onValueChange={value => edit(draft => { writePath(draft, ['series', 0, 'rotationStep'], Number(value)); writePath(draft, ['series', 0, 'rotationRange'], Number(value) === 0 ? [0, 0] : [-90, 90]); })} /></FieldRow>
        </ChartSection><ChartSection title="词项颜色"><PaletteEditor value={option.color || palette} onChange={value => edit(draft => { draft.color = value; })} /></ChartSection></>;
}
export function WordCloudAnimationSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <><ChartSection title="布局动画"><ChartFields option={option} edit={edit} prefix={['series', 0]} fields={[toggle('layoutAnimation', '逐词布局动画')]} /></ChartSection><ChartSection title="强调效果"><ChartFields option={option} edit={edit} prefix={['series', 0, 'emphasis']} fields={[select('focus', '聚焦模式', [['self', '自身'], ['series', '系列'], ['none', '无']], 'self'), number('textStyle.shadowBlur', '阴影模糊', 10, 0, 50), { ...color('textStyle.shadowColor', '阴影颜色', '#333'), solidOnly: true }]} /></ChartSection></>;
}
