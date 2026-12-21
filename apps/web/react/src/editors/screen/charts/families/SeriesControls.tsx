import { Button, FieldRow, NumericField, Select } from '@w3d/ui';
import { readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartColor, ChartSection, type EditOption } from '../Fields';
import { gradientSeriesLineColor, gradientSeriesPalette, setAutomaticGradientColor, setCustomGradientColor } from './gradient/colors';

interface SeriesControlProps { option: DataRecord; index: number; edit: EditOption }

export function PieSeriesControls({ option, index, edit, customColors }: SeriesControlProps & { customColors: unknown[] }) {
    const prefix = ['series', index], label = record(readPath(option, [...prefix, 'label'])), automatic = label.color === 'inherit';
    const formats = [{ value: '{b}', label: '数据名' }, { value: '{d}%', label: '百分比' }, { value: '{b}:{d}%', label: '数据名:百分比（横向）' }, { value: '{b}\n{d}%', label: '数据名+百分比（上下）' }, { value: '{d}%\n{b}', label: '百分比+数据名（上下）' }];
    return <div className="chart-config-fields">
        <FieldRow label="标签颜色来源"><Select label={'series.' + index + ' 标签颜色来源'} value={automatic ? 'auto' : 'custom'} options={[{ value: 'auto', label: '自动（跟随图例）' }, { value: 'custom', label: '自定义' }]} onValueChange={mode => {
            if (mode === 'auto') customColors[index] = structuredClone(label.color);
            edit(draft => writePath(draft, [...prefix, 'label', 'color'], mode === 'auto' ? 'inherit' : structuredClone(index in customColors ? customColors[index] : '#454E54')));
        }} /></FieldRow>
        {!automatic && <FieldRow label="标签颜色"><ChartColor label={'series.' + index + ' 标签颜色'} value={label.color} onChange={color => edit(draft => writePath(draft, [...prefix, 'label', 'color'], color))} /></FieldRow>}
        <FieldRow label="标签展示类型"><Select label={'series.' + index + ' 标签展示类型'} value={formats.some(item => item.value === label.formatter) ? String(label.formatter) : 'custom'} options={[...formats, { value: 'custom', label: '自定义模板' }]} onValueChange={value => { if (value !== 'custom') edit(draft => writePath(draft, [...prefix, 'label', 'formatter'], value)); }} /></FieldRow>
    </div>;
}

export function GradientSeriesControls({ option, index, edit, palette }: SeriesControlProps & { palette: unknown[] }) {
    const item = record(readPath(option, ['series', index])), colors = gradientSeriesPalette(option, palette);
    const effective = gradientSeriesLineColor(item, index, colors);
    return <><FieldRow label="线条颜色"><ChartColor label={'series.' + index + ' 线条颜色'} value={effective} onChange={color => edit(draft => {
        setCustomGradientColor(record(readPath(draft, ['series', index])), color);
    })} /></FieldRow>
        {item.customLineColor === true ? <Button onClick={() => edit(draft => {
            setAutomaticGradientColor(record(readPath(draft, ['series', index])), index, draft, palette);
        })}>恢复系列 {index + 1} 默认色</Button> : <p className="muted">使用基础色系{colors.length ? '中的颜色 ' + (index % colors.length + 1) : '默认颜色'}。</p>}
    </>;
}

export function DialSeriesControls({ option, index, edit }: SeriesControlProps) {
    const prefix = ['series', index], item = record(readPath(option, prefix));
    const raw = readPath(item, ['axisLine', 'lineStyle', 'color']);
    const ranges = Array.isArray(raw) && raw.length ? raw : [[1, 'rgba(0,212,230,0.2)']];
    return <ChartSection title="仪表盘颜色联动"><div className="chart-config-fields">
        {ranges.map((value, at) => {
            const stop = Array.isArray(value) ? value : [1, value];
            const update = (position: number, next: unknown) => edit(draft => writePath(draft, [...prefix, 'axisLine', 'lineStyle', 'color'], ranges.map((entry, i) => {
                const pair = Array.isArray(entry) ? [...entry] : [1, entry]; if (i === at) pair[position] = next; return pair;
            })));
            return <FieldRow key={at} label={'背景色段 ' + (at + 1)}><NumericField aria-label={'series.' + index + ' 背景色段阈值 ' + (at + 1)} value={Number(stop[0])} min={0} max={1} step={.1} onValueCommit={value => update(0, value)} />
                <ChartColor label={'series.' + index + ' 背景色段颜色 ' + (at + 1)} value={stop[1]} onChange={color => update(1, color)} /></FieldRow>;
        })}
        <FieldRow label="指针颜色"><ChartColor label={'series.' + index + ' 指针颜色'} value={readPath(item, ['data', 0, 'itemStyle', 'color']) ?? readPath(item, ['pointer', 'itemStyle', 'color'])} onChange={color => edit(draft => {
            writePath(draft, [...prefix, 'pointer', 'itemStyle', 'color'], color);
            if (Array.isArray(item.data) && item.data[0]) writePath(draft, [...prefix, 'data', 0, 'itemStyle', 'color'], color);
        })} /></FieldRow>
        <FieldRow label="联动刻度颜色"><ChartColor label={'series.' + index + ' 联动刻度颜色'} value={readPath(item, ['splitLine', 'lineStyle', 'color'])} onChange={color => edit(draft => {
            writePath(draft, [...prefix, 'splitLine', 'lineStyle', 'color'], color); writePath(draft, [...prefix, 'axisTick', 'lineStyle', 'color'], color);
        })} /></FieldRow>
    </div></ChartSection>;
}
