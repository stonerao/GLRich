import { chartSeriesStyleActionSchema, type ChartSeriesStyleAction } from '@w3d/contracts/schemas';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { resolveChartTheme } from '../../runtime/echarts/options';
import { setAutomaticGradientColor, setCustomGradientColor } from '../families/gradient/colors';
import { switchMixedSeriesType } from '../settings/series';

const supported = new Set(['BarCommon', 'BarCrossrange', 'BarStacked', 'BarLine', 'LineCommon', 'LineGradientSingle']);
const chineseOrdinals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const normal = (value: string) => value.trim().toLocaleLowerCase();
const seriesType = (key: string, item: DataRecord) => key === 'LineGradientSingle' ? 'line' : String(item.type || (key.startsWith('Line') ? 'line' : 'bar'));

function chartSeries(component: ScreenComponent) {
    const value = component.option.series, list = Array.isArray(value) ? value : value ? [value] : [];
    if (!list.length || list.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('当前图表没有可编辑的系列');
    return list as DataRecord[];
}

export function prepareChartSeriesStyle(component: ScreenComponent, input: unknown, canvas: DataRecord) {
    const result = chartSeriesStyleActionSchema.safeParse(input);
    if (!result.success) throw new Error('图表系列操作参数无效');
    const action = result.data, key = component.key || component.chartConfig?.key || '';
    if (!supported.has(key) || key === 'BarLine' && component.option.analysisMode && component.option.analysisMode !== 'legacy' || key === 'LineCommon' && component.option.comparisonMode === 'period') throw new Error('当前图表模式不支持该系列操作');
    const list = chartSeries(component), query = normal(action.series);
    let lineCount = 0;
    const candidates = list.map((item, index) => {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const ordinal = index + 1, aliases = [`系列 ${ordinal}`, `系列${ordinal}`, `第${ordinal}个系列`, `第${ordinal}系列`];
        if (index < chineseOrdinals.length) aliases.push(`第${chineseOrdinals[index]}个系列`, `第${chineseOrdinals[index]}系列`);
        if (seriesType(key, item) === 'line') {
            lineCount++;
            for (const count of [String(lineCount), chineseOrdinals[lineCount - 1]].filter(Boolean)) aliases.push(`第${count}条线`, `第${count}条折线`, `第${count}条曲线`);
        }
        return { index, name: name || `系列 ${ordinal}`, aliases: name ? [name, ...aliases] : aliases };
    });
    const exact = candidates.filter(item => item.aliases.some(name => normal(name) === query));
    const matching = exact.length ? exact : query === '当前系列' || query === '此系列' || query === '该系列'
        ? list.length === 1 ? candidates : []
        : candidates.filter(item => normal(item.name).includes(query));
    if (matching.length !== 1) throw new Error(matching.length > 1 || list.length > 1 && ['当前系列', '此系列', '该系列'].includes(query)
        ? '匹配到多个系列，请明确名称：' + candidates.map(item => item.name).join('、')
        : '未找到目标系列，请确认名称：' + candidates.map(item => item.name).join('、'));
    const index = matching[0].index, item = list[index], type = seriesType(key, item);
    if (!['bar', 'line'].includes(type)) throw new Error('目标系列类型不支持该操作');
    if (['smooth', 'lineType'].includes(action.property) && type !== 'line') throw new Error('目标系列不是折线');
    if (action.property === 'seriesType' && key !== 'BarLine') throw new Error('只有柱线混合图支持切换系列类型');
    const theme = action.property === 'color' && action.value === 'auto' && key === 'LineGradientSingle' ? resolveChartTheme(component, canvas) : {};
    return { action, index, palette: Array.isArray(theme.color) ? theme.color : [] };
}

export function applyChartSeriesStyle(component: ScreenComponent, prepared: { action: ChartSeriesStyleAction; index: number; palette: unknown[] }) {
    const { action, index, palette } = prepared, item = chartSeries(component)[index], key = component.key || component.chartConfig?.key || '';
    if (action.property === 'seriesType') {
        if (item.type !== action.value) {
            const previous = seriesType(key, item); item.type = action.value;
            if (previous !== action.value) switchMixedSeriesType(item, action.value);
        }
    } else if (action.property === 'label') item.label = { ...record(item.label), show: action.value === 'show' };
    else if (action.property === 'smooth') item.smooth = action.value === 'on';
    else if (action.property === 'lineType') item.lineStyle = { ...record(item.lineStyle), type: action.value };
    else if (key === 'LineGradientSingle') {
        if (action.value === 'auto') setAutomaticGradientColor(item, index, component.option, palette);
        else setCustomGradientColor(item, action.value);
    } else {
        const line = item.type === 'line' || !item.type && key.startsWith('Line');
        const itemStyle = { ...record(item.itemStyle) }, lineStyle = { ...record(item.lineStyle) };
        if (action.value === 'auto') { delete itemStyle.color; if (line) delete lineStyle.color; }
        else { itemStyle.color = action.value; if (line) lineStyle.color = action.value; }
        item.itemStyle = itemStyle;
        if (line) item.lineStyle = lineStyle;
    }
}
