import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { color, number, select, text, toggle } from '../../../schema';
import { readBarLabel } from './model';

const numeric = (path: string, label: string, fallback: number, min: number, max: number) => ({ ...number(path, label, fallback, min, max), nullable: true });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });
export const barLabelFontWeights: [string, string][] = [['normal', '常规'], ['bold', '加粗'], ['bolder', '更粗'], ['lighter', '较细']];
export const barLabelFields = {
    switches: [toggle('showValue', '显示数值'), toggle('showPercent', '显示百分比', false)],
    value: [numeric('valueFontSize', '数值字号', 14, 8, 48), solid('valueColor', '数值颜色', '#00d4ff'), select('valueFontWeight', '数值粗细', barLabelFontWeights, 'bold'), text('valueFormatter', '数值格式', '{value}'), numeric('valueOffsetX', '数值偏移X', 0, -200, 200), numeric('valueOffsetY', '数值偏移Y', 0, -200, 200)],
    percent: [select('percentBase', '百分比基准', [['total', '总和百分比'], ['max', '最大值百分比']], 'total'), numeric('percentDigits', '百分比小数位', 1, 0, 6), numeric('percentFontSize', '百分比字号', 12, 8, 48), solid('percentColor', '百分比颜色', '#ffef6d'), select('percentFontWeight', '百分比粗细', barLabelFontWeights, 'normal'), text('percentFormatter', '百分比格式', '{value}%'), numeric('percentOffsetX', '百分比偏移X', 0, -200, 200), numeric('percentOffsetY', '百分比偏移Y', 0, -200, 200)]
};
export function BarLabels({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const label = readBarLabel(record(option.bar25D).label), view = { ...option, bar25D: { ...record(option.bar25D), label } }, prefix = ['bar25D', 'label'];
    return <div role="group" aria-label="柱图标签配置">
        <ChartFields option={view} edit={edit} prefix={prefix} fields={barLabelFields.switches.slice(0, 1)} />
        {Boolean(label.showValue) && <ChartSection title="数值标签"><ChartFields option={view} edit={edit} prefix={prefix} fields={barLabelFields.value} /></ChartSection>}
        <ChartFields option={view} edit={edit} prefix={prefix} fields={barLabelFields.switches.slice(1)} />
        {Boolean(label.showPercent) && <ChartSection title="百分比标签"><ChartFields option={view} edit={edit} prefix={prefix} fields={barLabelFields.percent} /></ChartSection>}
    </div>;
}
