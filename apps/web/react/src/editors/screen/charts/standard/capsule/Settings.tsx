import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { PaletteEditor } from '../../SeriesEditor';
import { number, text, toggle } from '../../schema';

export const capsuleLayoutFields = [number('paddingLeft', '左侧边距', 50, 10), number('paddingRight', '右侧边距', 50, 10), number('itemHeight', '每块高度(px)', 10, 0)].map(field => ({ ...field, step: 1, nullable: true }));
export const capsuleTextFields = [{ ...number('valueFontSize', '所有文字大小', 16, 0), step: 1, nullable: true }, text('unit', '单位'), toggle('showValue', '显示数值')];

export function CapsuleSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <div role="group" aria-label="胶囊图度量配置">
        <ChartSection title="布局"><ChartFields option={option} edit={edit} fields={capsuleLayoutFields} /></ChartSection>
        <ChartSection title="文本"><ChartFields option={option} edit={edit} fields={capsuleTextFields} /></ChartSection>
        <PaletteEditor value={option.colors} onChange={colors => edit(draft => { draft.colors = colors; })} />
    </div>;
}
