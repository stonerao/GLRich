import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { SeriesEditor } from '../../SeriesEditor';
import { titleFields, toggle, tooltipFields } from '../../schema';
import { ColorSchemeSettings } from '../../settings/ColorScheme';
import { ObjectEditor } from '../../settings/ObjectEditor';
import { ThresholdLineSettings } from '../../settings/Threshold';
import { waterfallFields } from './fields';
import { readWaterfallColors, readWaterfallControls, setWaterfallControl, waterfallColors } from './model';

export function WaterfallBasic({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const displayed = { ...option, waterfall: { ...record(option.waterfall), colors: readWaterfallColors(option) } };
    const editColors: EditOption = update => edit(draft => {
        draft.waterfall = { ...record(draft.waterfall), colors: readWaterfallColors(draft) };
        update(draft);
    });
    return <div role="group" aria-label="瀑布图基础配置">
        <ColorSchemeSettings optionData={displayed} colorKey="waterfall" edit={editColors} fallback={waterfallColors} />
        <ChartSection title="标题"><ObjectEditor name="title" option={option} edit={edit} fields={titleFields} /></ChartSection>
        <ChartSection title="提示框"><ObjectEditor name="tooltip" option={option} edit={edit} fields={tooltipFields} /></ChartSection>
    </div>;
}
export function WaterfallSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const controls = readWaterfallControls(option);
    const editControls: EditOption = update => edit(draft => {
        const before = readWaterfallControls(draft), next = { ...before };
        update(next);
        for (const field of Object.keys(next)) if (next[field] !== before[field]) setWaterfallControl(draft, field, next[field]);
    });
    return <div role="group" aria-label="瀑布图度量配置">
        <ChartSection title="通用配置"><ChartFields option={controls} edit={editControls} fields={waterfallFields.global} /></ChartSection>
        <ChartSection title="颜色配置"><ChartFields option={controls} edit={editControls} fields={waterfallFields.colors.filter(field => controls.useCustomColors || !['positiveColor', 'negativeColor'].includes(field.path))} /></ChartSection>
        <ChartSection title="标签配置"><ChartFields option={controls} edit={editControls} fields={waterfallFields.label.filter(field => controls.labelShow || field.path === 'labelShow')} /></ChartSection>
        <ChartSection title="其他配置"><ChartFields option={controls} edit={editControls} fields={waterfallFields.total} /></ChartSection>
        <ThresholdLineSettings optionData={option} edit={edit} axis="y" />
        <details><summary>扩展瀑布图配置</summary>
            <ChartFields option={option} edit={edit} fields={[toggle('waterfall.showConnector', '显示连接线', false)]} />
            <SeriesEditor option={option} edit={edit} componentKey="Waterfall" allowTypeSwitch={false} />
        </details>
    </div>;
}
