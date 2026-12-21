import { useRef } from 'react';
import { Button, FieldRow, InlineColorPicker, Switch } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartColor, ChartFields, ChartSection, type EditOption } from './Fields';
import { color, labelFields, lineTypes, number, select, symbols, text, toggle, unit } from './schema';
import { fieldsForSeries } from './families/fields';
import { RadiusFields } from './families/Settings';
import type { PaletteAction } from './themes/model';
import { editSeriesDraft } from './families/model';
import { DialSeriesControls, GradientSeriesControls, PieSeriesControls } from './families/SeriesControls';
import { ThresholdLineSettings } from './settings/Threshold';
import { pieSeriesKeys, readSeriesConfig, seriesConfigKeys, switchMixedSeriesType } from './settings/series';
import { setAutomaticGradientColor } from './families/gradient/colors';
import { SeriesGlobal } from './settings/SeriesGlobal';
import { defaultThresholdAxis } from './settings/threshold-axis';

const common = [text('name', '系列名称'), select('type', '系列类型', [['bar', '柱状'], ['line', '折线'], ['scatter', '散点'], ['effectScatter', '涟漪散点'], ['pie', '饼图'], ['radar', '雷达'], ['funnel', '漏斗'], ['gauge', '仪表盘'], ['treemap', '树图']], 'bar'),
    text('stack', '堆叠分组'), number('xAxisIndex', 'X 轴索引', 0, 0), number('yAxisIndex', 'Y 轴索引', 0, 0),
    color('itemStyle.color', '系列颜色', ''), { ...number('itemStyle.opacity', '系列不透明度', 1, 0, 1), step: .1 },
    color('itemStyle.borderColor', '边框颜色', 'transparent'), number('itemStyle.borderWidth', '边框宽度', 0, 0),
    number('itemStyle.borderRadius', '圆角', 0, 0), ...labelFields];
const bar = [{ ...number('barWidth', '柱体宽度', 15, 1), nullable: true }, unit('barMaxWidth', '最大柱宽'),
    unit('barGap', '柱间距', '30%'), unit('barCategoryGap', '类目间距', '20%'), toggle('showBackground', '显示背景柱', false), color('backgroundStyle.color', '背景柱颜色', 'rgba(180,180,180,0.2)')];
const line = [toggle('smooth', '平滑折线', false), toggle('showSymbol', '显示标记'), select('symbol', '标记形状', symbols),
    number('symbolSize', '标记大小', 5, 0), number('lineStyle.width', '线条宽度', 3, 0), select('lineStyle.type', '线条类型', lineTypes),
    color('lineStyle.color', '线条颜色', ''), toggle('connectNulls', '连接空值', false),
    select('step', '阶梯线', [['false', '关闭'], ['start', '起点'], ['middle', '中间'], ['end', '终点']], 'false'),
    color('areaStyle.color', '区域颜色', ''), { ...number('areaStyle.opacity', '区域不透明度', 0, 0, 1), step: .1 }];
const emptySeriesTypes: Record<string, string> = { WaterPolo: 'liquidFill', LineCommon: 'line', LineGradientSingle: 'line', ScatterCommon: 'scatter', BubbleCommon: 'scatter' };

export function componentSeriesFields(componentKey: string, seriesType: string) {
    const pie = pieSeriesKeys.has(componentKey), type = pie ? 'pie' : seriesType;
    const fixedType = pie || ['Graph', 'Heatmap', 'Sankey'].includes(componentKey), cartesian = ['bar', 'line', 'scatter', 'effectScatter'].includes(type);
    return [...common.filter(field => (!fixedType || field.path !== 'type') && (cartesian || !['stack', 'xAxisIndex', 'yAxisIndex'].includes(field.path)) && (type !== 'pie' || field.path !== 'label.color')).map(field => {
        if (componentKey === 'Sankey' && field.path === 'label.position') return { ...field, fallback: 'right' };
        if (componentKey === 'BarLine' && field.path === 'type') return select('type', '系列类型', [['bar', '柱状'], ['line', '折线']], 'bar');
        if (componentKey === 'LineGradientSingle' && field.path === 'type') return select('type', '系列类型', [['line', '折线']], 'line');
        if (['ScatterCommon', 'BubbleCommon'].includes(componentKey) && field.path === 'type') return select('type', '系列类型', [['scatter', '普通'], ['effectScatter', '特效']], 'scatter');
        if (['funnel', 'pie'].includes(type) && field.path === 'label.fontSize') return { ...field, min: 0 };
        return field;
    }), ...(type === 'line' ? line.filter(field => componentKey !== 'LineGradientSingle' || !['areaStyle.color', 'lineStyle.color'].includes(field.path)) : type === 'bar' ? bar : fieldsForSeries(type).filter(field => componentKey !== 'Dial' || field.path !== 'pointer.itemStyle.color')),
    ...(componentKey === 'LineGradientSingle' ? [toggle('customLineColor', '独立线条颜色', false)] : []),
    ...(componentKey === 'BubbleCommon' ? [number('bubbleSizeRange.min', '最小气泡尺寸', 10, 0), number('bubbleSizeRange.max', '最大气泡尺寸', 100, 0)] : [])];
}

export function PaletteEditor({ value, onChange, minimum = 0, minItems = 0, addColor = '#31c7d5', repeatLast = false, solidOnly = false }: { value: unknown; onChange: (next: unknown[], action: PaletteAction) => void; minimum?: number; minItems?: number; addColor?: string; repeatLast?: boolean; solidOnly?: boolean }) {
    const colors = Array.isArray(value) ? value : [];
    return <ChartSection title="系列配色"><div className="chart-palette">
        {colors.map((item, index) => <div key={index} className="chart-palette-item">{solidOnly ? <InlineColorPicker label={'配色 ' + (index + 1)} value={typeof item === 'string' ? item : ''}
            onValueChange={next => onChange(colors.map((color, i) => i === index ? next : color), { type: 'update', index })} /> : <ChartColor label={'配色 ' + (index + 1)} value={item}
            onChange={next => onChange(colors.map((color, i) => i === index ? next : color), { type: 'update', index })} />}
            <Button variant="ghost" disabled={index < minimum || colors.length <= minItems} aria-label={'删除配色 ' + (index + 1)} onClick={() => onChange(colors.filter((_, i) => i !== index), { type: 'remove', index })}>×</Button></div>)}
        <Button onClick={() => onChange([...colors, repeatLast ? structuredClone(colors[colors.length - 1] || '#2c2c31') : addColor], { type: 'add', index: colors.length })}>添加颜色</Button>
    </div></ChartSection>;
}

export function SeriesEditor({ option, edit, componentKey = '', palette = [], customLabelColors, allowTypeSwitch = true, showYAxisSelect }: { option: DataRecord; edit: EditOption; componentKey?: string; palette?: unknown[]; customLabelColors?: unknown[]; allowTypeSwitch?: boolean; showYAxisSelect?: boolean }) {
    const localColors = useRef<unknown[]>([]), colors = customLabelColors ?? localColors.current;
    const pie = pieSeriesKeys.has(componentKey), fixedSeriesCount = pie || ['Graph', 'Heatmap', 'Sankey'].includes(componentKey);
    const series = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    const editSeries: EditOption = update => edit(draft => editSeriesDraft(draft, update));
    const original = seriesConfigKeys.has(componentKey), displayed = series.map(item => readSeriesConfig(componentKey, item));
    const showYAxis = showYAxisSelect ?? (Array.isArray(option.yAxis) && option.yAxis.length > 1);
    const xAxis = record(Array.isArray(option.xAxis) ? option.xAxis[0] : option.xAxis);
    const thresholdAxis = defaultThresholdAxis(componentKey, option);
    return <>
        {!series.length && <p role="status">{pie ? '暂无可编辑的系列。' : '暂无数据系列，请先配置数据。'}</p>}
        {original && <SeriesGlobal option={option} componentKey={componentKey} edit={edit} />}
        {componentKey === 'LineGradientSingle' && <FieldRow label="全局平滑折线"><Switch aria-label="全局平滑折线" checked={series.length > 0 && series.every(item => record(item).smooth === true)} onCheckedChange={smooth => editSeries(draft => { (draft.series as unknown[]).forEach(item => { record(item).smooth = smooth; }); })} /></FieldRow>}
        {displayed.map((item, index) => { const type = String(record(item).type || 'bar');
            const fields = componentSeriesFields(componentKey, type).filter(field => (allowTypeSwitch || field.path !== 'type') && (showYAxisSelect !== false || field.path !== 'yAxisIndex') && (componentKey !== 'BarLine' || field.path !== 'yAxisIndex') && (!original || !!record(item.label).show || !field.path.startsWith('label.') || field.path === 'label.show')).map(field => {
                if (!original) return field;
                if (field.path === 'itemStyle.borderRadius') return { ...field, nullable: true };
                if (field.path === 'label.fontSize') return { ...field, min: componentKey === 'BarLine' ? 8 : 1, nullable: true };
                if (field.path === 'lineStyle.width' && ['BarLine', 'LineCommon'].includes(componentKey)) return { ...field, min: 1, max: componentKey === 'BarLine' ? 20 : 100, nullable: true };
                if (field.path === 'symbolSize' && ['BarLine', 'LineCommon'].includes(componentKey)) return { ...field, min: componentKey === 'LineCommon' ? 1 : 0, max: componentKey === 'BarLine' ? 50 : 100, nullable: true };
                return field;
            });
            if (componentKey === 'BarLine' && showYAxis) fields.push(select('yAxisIndex', 'Y轴位置', [['0', '左侧Y轴'], ['1', '右侧Y轴']], type === 'line' ? '1' : '0'));
            const editRow: EditOption = update => editSeries(draft => {
                const items = draft.series as unknown[], item = readSeriesConfig(componentKey, items[index]), previousType = item.type;
                items[index] = item; update(draft);
                if (componentKey === 'BarLine' && item.type !== previousType && (item.type === 'bar' || item.type === 'line')) switchMixedSeriesType(item, item.type);
            });
            return <ChartSection key={index} title={String(record(item).name || '系列 ' + (index + 1))}>
            {!fixedSeriesCount && <div className="chart-series-actions"><Button variant="ghost" onClick={() => { colors.splice(index, 1); edit(draft => { draft.series = series.filter((_, i) => i !== index); }); }}>删除此系列</Button></div>}
            {['pie', 'gauge'].includes(type) && <RadiusFields option={{ ...option, series }} edit={editSeries} prefix={['series', index]} gauge={type === 'gauge'} />}
            {type === 'pie' && <PieSeriesControls option={{ ...option, series }} index={index} edit={editSeries} customColors={colors} />}
            {componentKey === 'LineGradientSingle' && <GradientSeriesControls option={{ ...option, series }} index={index} edit={editSeries} palette={palette} />}
            {componentKey === 'Dial' && <DialSeriesControls option={{ ...option, series }} index={index} edit={editSeries} />}
            <ChartFields option={{ ...option, series: displayed }} edit={editRow} prefix={['series', index]} fields={fields} />
            {componentKey === 'BubbleCommon' && <p className="muted">第三维数据按实际最小/最大值映射到气泡尺寸；标记大小用于缺少大小数据的点。</p>}
        </ChartSection>; })}
        {!fixedSeriesCount && <Button onClick={() => edit(draft => {
            const type = record(series[0]).type || emptySeriesTypes[componentKey] || 'bar';
            const next: DataRecord = { ...structuredClone(readSeriesConfig(componentKey, series[0] || { type })), name: '系列 ' + (series.length + 1), type };
            if (!series.length && ['ScatterCommon', 'BubbleCommon'].includes(componentKey)) next.symbolSize = componentKey === 'BubbleCommon' ? 20 : 12;
            if (!series.length && componentKey === 'LineGradientSingle') { next.smooth = false; next.symbolSize = 5; }
            if (componentKey === 'LineGradientSingle') setAutomaticGradientColor(next, series.length, option, palette);
            if (!series.length && original) {
                if (type === 'line') { next.symbolSize = 5; next.smooth = false; }
                else next.barWidth = componentKey === 'BarCrossrange' ? null : 15;
                if (componentKey === 'BarStacked') next.stack = 'total';
            }
            if (Object.hasOwn(next, 'id')) next.id = crypto.randomUUID();
            draft.series = [...series, next];
        })}>添加系列</Button>}
        {(original || displayed.some(item => ['bar', 'line', 'scatter', 'effectScatter'].includes(String(item.type)))) && <ThresholdLineSettings optionData={option} edit={edit} axis={thresholdAxis} />}
        {!pie && (componentKey === 'BarCrossrange' || record(option.barCrossrange).sortOrder !== undefined || displayed.every(item => item.type === 'bar') && xAxis.type === 'value') ? <ChartSection title="横向排序"><ChartFields option={option} edit={edit}
            fields={[select('barCrossrange.sortOrder', '排序方式', [['none', '原始顺序'], ['asc', '升序'], ['desc', '降序']], 'none')]} /></ChartSection> : null}
    </>;
}

