import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { PaletteEditor } from '../../SeriesEditor';
import { areaBasicFields } from './fields';
import { areaPalette, readAreaBasic } from './model';

export function AreaBasic({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const area = record(option.area25D), colors = Array.isArray(area.colors) ? area.colors : areaPalette;
    const view = { ...option, area25D: readAreaBasic(area) };
    return <div role="group" aria-label="面积图基础配置">
        <div role="group" aria-label="area25D 辅助色"><PaletteEditor value={colors} minItems={1} addColor={areaPalette[colors.length % areaPalette.length]} onChange={colors => edit(draft => { draft.area25D = { ...record(draft.area25D), colors }; })} /></div>
        <ChartSection title="3D效果"><ChartFields option={view} edit={edit} prefix={['area25D']} fields={areaBasicFields.depth} /></ChartSection>
        <ChartSection title="线条"><ChartFields option={view} edit={edit} prefix={['area25D']} fields={areaBasicFields.line} /></ChartSection>
        <ChartSection title="提示框"><ChartFields option={view} edit={edit} prefix={['area25D', 'tooltip']} fields={areaBasicFields.tooltip} /></ChartSection>
    </div>;
}
