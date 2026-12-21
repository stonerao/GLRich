import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { PaletteEditor } from '../../SeriesEditor';
import { color, number, toggle, type ChartField } from '../../schema';
import { readRingGroupConfig, ringGroupPalette } from './model';

export const ringGroupFields: { title: string; fields: ChartField[] }[] = [
    { title: '环形样式', fields: [number('innerRadius', '内圈半径', 60, 20, 80), number('outerRadius', '外圈半径', 80, 30, 95), number('startAngle', '起始角度', 90, 0, 360), toggle('clockwise', '顺时针'), number('centerX', 'X轴中心', 50, 0, 100), number('centerY', 'Y轴中心', 45, 0, 100)] },
    { title: '背景环', fields: [toggle('showBackground', '显示背景'), color('backgroundColor', '背景颜色', 'rgba(200,200,200,0.3)')] },
    { title: '中心标签', fields: [toggle('showLabel', '显示标签'), toggle('showName', '显示名称'), toggle('showValue', '显示数值'), toggle('showPercent', '显示百分比'), color('labelColor', '名称颜色', '#ffffff'), color('valueColor', '数值颜色', '#ffffff'), color('percentColor', '百分比颜色', ''), number('labelFontSize', '名称字号', 14, 10, 30), number('valueFontSize', '数值字号', 18, 12, 40), number('percentDecimals', '百分比小数', 1, 0, 4)] }
];

export function RingGroupSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const displayed = { ...option, ringGroup: readRingGroupConfig(option) };
    const editConfig: EditOption = update => edit(draft => { draft.ringGroup = readRingGroupConfig(draft); update(draft); });
    return <>
        {ringGroupFields.map(section => <ChartSection key={section.title} title={section.title}><ChartFields option={displayed} edit={editConfig} prefix={['ringGroup']} fields={section.fields.map(field => ({ ...field, nullable: field.kind === 'number', solidOnly: field.path === 'percentColor' && typeof displayed.ringGroup.percentColor === 'string' }))} /></ChartSection>)}
        <p className="muted">百分比颜色留空时跟随各环配色。</p>
        <PaletteEditor value={ringGroupPalette(option)} onChange={colors => edit(draft => {
            draft.ringGroup = { ...readRingGroupConfig(draft), colors };
            const mixed = record(draft.mixed25D), inherited = record(mixed.colors);
            if (Array.isArray(inherited.auxiliary) && inherited.auxiliary.length) draft.mixed25D = { ...mixed, colors: { ...inherited, auxiliary: structuredClone(colors) } };
        })} />
    </>;
}
