import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { cloneRuntime } from '../../../runtime/scripts/clone';
import { chartData, display, escapeHtml, list, numberOf } from '../../standard/data';
import { readGLConfig } from './model';

const keyOf = (value: unknown) => JSON.stringify([typeof value, value]);
interface GridPoint { x: number; y: number; z: number | null; rawValue?: unknown; row?: DataRecord; originalIndex?: number; conflicting?: boolean }
const maxSurfaceGridPoints = 40000;
function sampledSourceAxes(xValues: number[], yValues: number[]) {
    const xMin = Math.min(2, xValues.length), yMin = Math.min(2, yValues.length);
    let xCount = Math.min(xValues.length, Math.floor(maxSurfaceGridPoints / yMin), Math.max(xMin, Math.floor(Math.sqrt(maxSurfaceGridPoints * xValues.length / yValues.length))));
    const yCount = Math.min(yValues.length, Math.max(yMin, Math.floor(maxSurfaceGridPoints / xCount)));
    xCount = Math.min(xValues.length, Math.floor(maxSurfaceGridPoints / yCount));
    const pick = (values: number[], count: number) => count === values.length ? values : count === 1 ? [values[0]] : Array.from({ length: count }, (_, index) => values[Math.round(index * (values.length - 1) / (count - 1))]);
    return { x: pick(xValues, xCount), y: pick(yValues, yCount), sourceCoordinatesSampled: true };
}
function surfaceAxes(xValues: number[], yValues: number[], resolution: number) {
    const uniform = (values: number[]) => [...new Set(Array.from({ length: resolution }, (_, index) => {
        if (index === 0) return values[0];
        if (index === resolution - 1) return values[values.length - 1];
        return values[0] + (values[values.length - 1] - values[0]) * index / (resolution - 1);
    }))];
    const xUniform = uniform(xValues), yUniform = uniform(yValues);
    if (xValues.length * yValues.length > maxSurfaceGridPoints) return { x: xUniform, y: yUniform, sourceCoordinatesSampled: true };
    const extras = (values: number[], samples: number[]) => { const known = new Set(values); return samples.filter(value => !known.has(value)); };
    const xExtra = extras(xValues, xUniform), yExtra = extras(yValues, yUniform);
    let xCount = xExtra.length, yCount = yExtra.length;
    // 优先保留观测坐标；网格达到上限时只减少新增的插值坐标。
    while ((xValues.length + xCount) * (yValues.length + yCount) > maxSurfaceGridPoints) {
        if (xCount && (!yCount || xCount / xExtra.length >= yCount / yExtra.length)) xCount--; else yCount--;
    }
    const merge = (values: number[], candidates: number[], count: number) => {
        const retained = count === candidates.length ? candidates : Array.from({ length: count }, (_, index) => candidates[Math.floor((index + .5) * candidates.length / count)]);
        return [...values, ...retained].sort((a, b) => a - b);
    };
    return { x: merge(xValues, xExtra, xCount), y: merge(yValues, yExtra, yCount), sourceCoordinatesSampled: false };
}
export function sourceGrid(component: ScreenComponent) {
    const data = chartData(component), xField = data.channel('x', 0), yField = data.channel('y', 1), zField = data.channel('z', data.channel('value', 2));
    const rows = data.rows.map((row, index) => ({ x: data.value(row, xField), y: data.value(row, yField), z: numberOf(data.value(row, zField)), rawValue: data.value(row, zField), row, originalIndex: data.sourceIndices[index] }));
    return { ...data, rows, xField, yField, zField };
}

export function surfaceGrid(component: ScreenComponent) {
    const input = sourceGrid(component), points = new Map<string, GridPoint>(), xs = new Set<number>(), ys = new Set<number>();
    let invalidCoordinates = 0, conflicts = 0;
    for (const row of input.rows) {
        const x = numberOf(row.x), y = numberOf(row.y); if (x === null || y === null) { invalidCoordinates++; continue; }
        xs.add(x); ys.add(y); const key = JSON.stringify([x, y]), previous = points.get(key);
        if (previous && (previous.z !== row.z || previous.conflicting)) { if (!previous.conflicting) conflicts++; points.set(key, { x, y, z: null, conflicting: true }); }
        else points.set(key, { x, y, z: row.z, rawValue: row.rawValue, row: row.row, originalIndex: row.originalIndex });
    }
    const xValues = [...xs].sort((a, b) => a - b), yValues = [...ys].sort((a, b) => a - b), config = record(record(component.option.surface3D).interpolation), interpolate = config.enable !== false && xValues.length > 1 && yValues.length > 1;
    const resolution = Math.max(2, Math.min(200, Math.floor(Number(config.resolution ?? 50))));
    const bracket = (values: number[], value: number) => { let low = 0, high = values.length - 1; while (high - low > 1) { const middle = Math.floor((low + high) / 2); if (values[middle] <= value) low = middle; else high = middle; } return [low, high]; };
    const output: (GridPoint & { interpolated: boolean })[] = [], axes = interpolate ? surfaceAxes(xValues, yValues, resolution) : xValues.length * yValues.length > maxSurfaceGridPoints ? sampledSourceAxes(xValues, yValues) : { x: xValues, y: yValues, sourceCoordinatesSampled: false }, outputX = axes.x, outputY = axes.y;
    for (const x of outputX) for (const y of outputY) {
        const exact = points.get(JSON.stringify([x, y])); if (exact) { output.push({ ...exact, interpolated: false }); continue; }
        if (!interpolate) { output.push({ x, y, z: null, interpolated: false }); continue; }
        const [x0, x1] = bracket(xValues, x), [y0, y1] = bracket(yValues, y), tx = (x - xValues[x0]) / (xValues[x1] - xValues[x0]), ty = (y - yValues[y0]) / (yValues[y1] - yValues[y0]);
        const corners = [[x0, y0, (1 - tx) * (1 - ty)], [x1, y0, tx * (1 - ty)], [x0, y1, (1 - tx) * ty], [x1, y1, tx * ty]].filter(([, , weight]) => weight > 1e-12);
        let z: number | null = 0;
        for (const [xi, yi, weight] of corners) { const value = points.get(JSON.stringify([xValues[xi], yValues[yi]]))?.z; if (value === null || value === undefined) { z = null; break; } z += value * weight; }
        output.push({ x, y, z, interpolated: true });
    }
    const observations = axes.sourceCoordinatesSampled ? [...points.values()].filter(point => point.z !== null && !point.conflicting) : [];
    return { ...input, points: output, observations, xValues, yValues, dataShape: [outputX.length, outputY.length], invalidCoordinates, conflicts, interpolate, sourceCoordinatesSampled: axes.sourceCoordinatesSampled };
}

export function buildGLChart(component: ScreenComponent): DataRecord {
    const option = cloneRuntime(component.option), surface = (component.key || component.chartConfig?.key) === 'Surface3D', config = readGLConfig(surface ? 'surface3D' : 'bar3D', option), grid = record(option.grid3D), light = record(config.light), effect = record(config.postEffect), baseEffect = record(grid.postEffect), colors = record(config.colors), auxiliary = colors.auxiliary;
    const palette = Array.isArray(auxiliary) && auxiliary.length ? auxiliary : record(option.visualMap).inRange;
    const source = sourceGrid(component), template = list(option.series)[0] || {};
    const typeLabels = (values: unknown[]) => {
        const labels = values.map(display), counts = new Map<string, number>();
        for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
        return values.map((value, index) => labels[index] + (counts.get(labels[index])! > 1 ? ' [' + typeof value + ']' : ''));
    };
    let data: DataRecord[], observations: DataRecord[] = [], xAxis = record(option.xAxis3D), yAxis = record(option.yAxis3D), notice = '', dataShape: number[] | undefined;
    if (surface) {
        const result = surfaceGrid(component);
        dataShape = result.dataShape;
        data = result.points.map(point => ({ value: [point.x, point.y, point.z], rawValue: point.interpolated ? point.z : point.rawValue, rawX: point.x, rawY: point.y, row: point.row, originalIndex: point.originalIndex, interpolated: point.interpolated, conflicting: point.conflicting }));
        observations = result.observations.map(point => ({ value: [point.x, point.y, point.z], rawValue: point.rawValue, rawX: point.x, rawY: point.y, row: point.row, originalIndex: point.originalIndex, interpolated: false }));
        xAxis = { ...xAxis, type: 'value', min: typeof xAxis.min === 'number' ? xAxis.min : result.xValues[0], max: typeof xAxis.max === 'number' ? xAxis.max : result.xValues.at(-1) };
        yAxis = { ...yAxis, type: 'value', min: typeof yAxis.min === 'number' ? yAxis.min : result.yValues[0], max: typeof yAxis.max === 'number' ? yAxis.max : result.yValues.at(-1) };
        const messages: string[] = [];
        if (result.invalidCoordinates || result.conflicts) messages.push(`${result.invalidCoordinates} 条坐标无效，${result.conflicts} 个网格点存在冲突；缺口保持未知。`);
        if (result.sourceCoordinatesSampled) messages.push('原始坐标网格超过 40000 点，曲面已采样；有效观测点另以散点显示。');
        notice = messages.join(' ');
    } else {
        const xs = [...new Map(source.rows.filter(row => row.x !== null && row.x !== undefined).map(row => [keyOf(row.x), row.x])).values()], ys = [...new Map(source.rows.filter(row => row.y !== null && row.y !== undefined).map(row => [keyOf(row.y), row.y])).values()];
        const xIndices = new Map(xs.map((value, index) => [keyOf(value), index])), yIndices = new Map(ys.map((value, index) => [keyOf(value), index]));
        data = source.rows.flatMap(row => row.z === null || row.x === null || row.x === undefined || row.y === null || row.y === undefined ? [] : [{ value: [xIndices.get(keyOf(row.x)), yIndices.get(keyOf(row.y)), row.z], rawX: row.x, rawY: row.y, rawValue: row.rawValue, row: row.row, originalIndex: row.originalIndex }]);
        xAxis = { ...xAxis, type: 'category', data: typeLabels(xs) }; yAxis = { ...yAxis, type: 'category', data: typeLabels(ys) };
    }
    let minimum = Infinity, maximum = -Infinity;
    for (const points of [data, observations]) for (const point of points) { const value = numberOf((point.value as unknown[])[2]); if (value !== null) { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value); } }
    const hasValues = minimum !== Infinity, style = record(surface ? config.surfaceStyle : config.barStyle), title = record(config.title);
    const series: DataRecord = { ...template, type: surface ? 'surface' : 'bar3D', data, dataShape, encode: undefined, shading: style.shading ?? template.shading ?? (surface ? 'color' : 'lambert'), itemStyle: { ...record(template.itemStyle), opacity: style.opacity ?? record(template.itemStyle).opacity ?? .9 }, emphasis: { ...record(template.emphasis), itemStyle: { ...record(record(template.emphasis).itemStyle), ...(colors.selected ? { color: colors.selected } : {}) } } };
    if (surface) series.wireframe = { ...record(template.wireframe), show: style.wireframe ?? record(template.wireframe).show ?? true, lineStyle: { ...record(record(template.wireframe).lineStyle), color: style.wireframeColor ?? record(record(template.wireframe).lineStyle).color, width: style.wireframeWidth ?? 1 } };
    else Object.assign(series, { barSize: style.barSize ?? template.barSize ?? 15, bevelSize: style.bevelSize ?? template.bevelSize ?? .5 });
    return { ...option, dataset: undefined, title: { show: title.show === true, text: title.text || '', left: title.position === 'center' ? 'center' : title.position === 'right' ? undefined : title.left ?? 30, right: title.position === 'right' ? title.left ?? 30 : undefined, top: title.top ?? 15, textStyle: { color: title.color ?? colors.text ?? '#bcd3eb', fontSize: title.fontSize ?? 24, fontWeight: title.fontWeight ?? 'normal' } },
        visualMap: { ...record(option.visualMap), min: hasValues ? minimum : 0, max: hasValues ? maximum : 1, inRange: { ...record(record(option.visualMap).inRange), color: Array.isArray(palette) ? palette : record(palette).color } },
        grid3D: { ...grid, viewControl: { ...record(grid.viewControl), ...record(config.viewControl) }, light: { ...record(grid.light), main: { ...record(record(grid.light).main), intensity: light.mainIntensity ?? record(record(grid.light).main).intensity, shadow: light.shadow ?? record(record(grid.light).main).shadow }, ambient: { ...record(record(grid.light).ambient), intensity: light.ambientIntensity ?? record(record(grid.light).ambient).intensity } },
            postEffect: { ...baseEffect, enable: effect.enable ?? baseEffect.enable, bloom: { ...record(baseEffect.bloom), enable: effect.bloom ?? record(baseEffect.bloom).enable }, SSAO: { ...record(baseEffect.SSAO), enable: effect.ssao ?? record(baseEffect.SSAO).enable } } },
        xAxis3D: xAxis, yAxis3D: yAxis, zAxis3D: { ...record(option.zAxis3D), type: 'value' }, series: observations.length ? [series, { name: '原始观测点', type: 'scatter3D', data: observations, symbolSize: 3, itemStyle: { opacity: .85 }, emphasis: { label: { show: false } } }] : [series], __missingValue: !hasValues, __notice: notice,
        tooltip: { ...record(option.tooltip), formatter: (input: unknown) => { const point = record(record(input).data), values = point.value as unknown[] | undefined; return values ? `${escapeHtml(source.xField)}: ${escapeHtml(point.rawX)}<br/>${escapeHtml(source.yField)}: ${escapeHtml(point.rawY)}<br/>${escapeHtml(source.zField)}: ${escapeHtml(values[2])}${point.interpolated ? '<br/>插值结果' : ''}` : ''; } } };
}
