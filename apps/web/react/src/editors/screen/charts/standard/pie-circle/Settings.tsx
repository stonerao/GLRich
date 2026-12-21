import { FieldRow, Input, NumericField, Select } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { SeriesEditor } from '../../SeriesEditor';
import { toggle, writePath } from '../../schema';
import { scalarCell } from '../data';
import { pieCircleCenterFields, pieCirclePrecision, pieCirclePresetOptions, pieCircleProgressFields, pieCircleShapeFields, pieCircleTrackFields, pieCircleTrackWidth } from './fields';
import { applyPieCirclePreset, defaultPieCircleSeries, pieCircleDefaultProgressStyle, pieCircleDefaultTrackStyle, pieCircleMeasure, readPieCircleCenter, readPieCircleShape, syncPieCircleStart } from './model';

function pieCircleStyleItem(value: unknown): DataRecord {
    return value === undefined ? {} : value !== null && typeof value === 'object' && !Array.isArray(value) ? { ...record(value) } : { value };
}

function ensurePieCircleSeries(option: DataRecord): DataRecord {
    const series = Array.isArray(option.series) ? option.series : [];
    if (!series[0]) {
        series[0] = defaultPieCircleSeries(readPieCircleShape(option).startAngle);
        option.series = series;
    }
    return record(series[0]);
}

export function PieCircleSeries({ component, edit, onBoundValueEdit }: { component: ScreenComponent; edit: EditOption; onBoundValueEdit?: () => void }) {
    const option = component.option, cell = scalarCell(component), measure = pieCircleMeasure(component), shape = readPieCircleShape(option), center = readPieCircleCenter(option);
    const series = Array.isArray(option.series) ? option.series : [], first = series[0] ? record(series[0]) : defaultPieCircleSeries(shape.startAngle), data = Array.isArray(first.data) ? first.data : [];
    const styleData = data.slice();
    for (const index of [0, 1] as const) {
        const item = pieCircleStyleItem(styleData[index]);
        if (!item.itemStyle) item.itemStyle = { ...(index === 0 ? pieCircleDefaultProgressStyle : pieCircleDefaultTrackStyle) };
        styleData[index] = item;
    }
    const styleOption = { ...option, series: [{ ...first, data: styleData }, ...series.slice(1)] };
    const displayed = { ...option, circleShape: shape, centerLabel: center };
    const presetValue = String(shape.angleRange ?? 360), presets = [...pieCirclePresetOptions];
    if (!presets.some(item => item.value === presetValue)) presets.push({ value: presetValue, label: '自定义 ' + presetValue + '°' });
    const editShape: EditOption = update => edit(draft => {
        draft.circleShape = readPieCircleShape(draft);
        const before = record(draft.circleShape).startAngle;
        update(draft);
        if (record(draft.circleShape).startAngle !== before) syncPieCircleStart(draft, record(draft.circleShape).startAngle);
    });
    const editCenter: EditOption = update => edit(draft => { draft.centerLabel = readPieCircleCenter(draft); update(draft); });
    const editPrecision: EditOption = update => edit(draft => { update(draft); draft.precision = Number(draft.precision); });
    const editSeries: EditOption = update => edit(draft => { ensurePieCircleSeries(draft); update(draft); });
    const editStyle = (index: 0 | 1): EditOption => update => edit(draft => {
        const target = ensurePieCircleSeries(draft), items = Array.isArray(target.data) ? target.data : [], item = pieCircleStyleItem(items[index]);
        if (!item.itemStyle) item.itemStyle = { ...(index === 0 ? pieCircleDefaultProgressStyle : pieCircleDefaultTrackStyle) };
        items[index] = item;
        target.data = items;
        update(draft);
    });
    return <div role="group" aria-label="圆环进度度量配置">
        <ChartSection title="数据配置"><FieldRow label="数值"><NumericField aria-label="圆环 数值" value={measure.value} nullable min={0} max={100} step={0.1} disabled={!cell.path} onValueCommit={value => {
            const path = cell.path;
            if (!path) return;
            edit(draft => writePath(draft, path, value));
            if (cell.requestDependent) onBoundValueEdit?.();
        }} /></FieldRow><ChartFields option={option} edit={editPrecision} fields={[pieCirclePrecision]} /></ChartSection>
        <ChartSection title="圆环形态"><ChartFields option={displayed} edit={editShape} prefix={['circleShape']} fields={pieCircleShapeFields.slice(0, 1)} />
            <FieldRow label="形态预设"><Select label="圆环 形态预设" value={presetValue} options={presets} onValueChange={value => edit(draft => applyPieCirclePreset(draft, Number(value)))} /></FieldRow>
            <ChartFields option={displayed} edit={editShape} prefix={['circleShape']} fields={pieCircleShapeFields.slice(1).filter(field => shape.style === 'segmented' || !['segmentCount', 'segmentGap'].includes(field.path))} />
        </ChartSection>
        <ChartSection title="中心标签"><FieldRow label="内容"><Input aria-label="圆环 中心标签内容" value={measure.text} disabled /></FieldRow>
            <ChartFields option={displayed} edit={editCenter} prefix={['centerLabel']} fields={pieCircleCenterFields} />
        </ChartSection>
        <ChartSection title="进度条样式"><ChartFields option={styleOption} edit={editStyle(0)} prefix={['series', 0, 'data', 0, 'itemStyle']} fields={pieCircleProgressFields} /></ChartSection>
        <ChartSection title="轨道样式"><ChartFields option={styleOption} edit={editStyle(1)} prefix={['series', 0, 'data', 1, 'itemStyle']} fields={pieCircleTrackFields} />
            {Array.isArray(first.radius) && <ChartFields option={styleOption} edit={editSeries} prefix={['series', 0]} fields={[pieCircleTrackWidth]} />}
        </ChartSection>
        <details><summary>扩展圆环配置</summary><ChartFields option={displayed} edit={editCenter} prefix={['centerLabel']} fields={[toggle('show', '显示中心数值')]} />
            <SeriesEditor option={option} edit={edit} componentKey="PieCircle" allowTypeSwitch={false} />
        </details>
    </div>;
}
