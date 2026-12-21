import { cliRuntimeAnalysisAxisPathSchema, type CliRuntimeAnalysisChoice } from '@w3d/contracts/schemas';
import type { HierarchyPath } from '../charts/hierarchy';
import { dimensionAxis, filterDimensionPath } from '../data';
import type { AnalysisOption, AnalysisRow } from '../types';
import { boxPlotLabels, boxPlotObservedSelection, boxPlotSelection } from './boxplot';
import type { AnalysisControlMark } from './cli-control';
import type { BIBoxPlotResult, BIQuerySelection } from './model';

type PathChoice = Extract<CliRuntimeAnalysisChoice, { path: unknown }>;
type AxisOption = Pick<AnalysisOption, 'dimensions' | 'fields'>;

export function dimensionChoices(
    pivot: boolean, rows: AnalysisRow[], path: HierarchyPath, option: AxisOption,
    pick: (kind: PathChoice['kind'], label: string, path: HierarchyPath) => void,
) {
    const field = option.dimensions[path.length], column = pivot && option.fields.column;
    const marks: AnalysisControlMark[] = [];
    function append(kind: PathChoice['kind'], label: string, picked: HierarchyPath) {
        const valid = cliRuntimeAnalysisAxisPathSchema.safeParse(picked);
        if (valid.success) marks.push({ value: { kind, path: valid.data }, label, select: () => pick(kind, label, valid.data) });
    }
    for (const group of dimensionAxis(filterDimensionPath(rows, path), field)) {
        const rowPath = field ? [...path, { field, value: group.value }] : path;
        const label = field ? group.label : '汇总';
        if (field) append(pivot ? 'pivot-row' : 'hierarchy-node', label, rowPath);
        if (column) dimensionAxis(group.rows, column).forEach(cell => append('pivot-cell', label + ' / ' + cell.label,
            [...rowPath, { field: column, value: cell.value }]));
    }
    return marks;
}

export function selectedDimensionChoice(pivot: boolean, option: AxisOption, selection: BIQuerySelection | null): PathChoice | null {
    const values = selection?.filters.flatMap(item => item.operator === 'values' && item.values.length === 1
        ? [{ field: item.field, value: item.values[0] }] : []) ?? [];
    if (!values.length || values.length !== selection?.filters.length) return null;
    const parsed = cliRuntimeAnalysisAxisPathSchema.safeParse(values);
    if (!parsed.success) return null;
    const { data: path } = parsed;
    const cell = pivot && !!option.fields.column && path.at(-1)?.field === option.fields.column;
    const dimensions = cell ? path.slice(0, -1) : path;
    if (!dimensions.every((item, index) => item.field === option.dimensions[index])) return null;
    return { kind: pivot ? cell ? 'pivot-cell' : 'pivot-row' : 'hierarchy-node', path };
}

export function boxChoices(result: BIBoxPlotResult, canShowDetails: boolean, select: (pick: ReturnType<typeof boxPlotSelection>, detail: boolean) => void) {
    const labels = boxPlotLabels(result), groupLabels = new Map(result.groups.map((group, index) => [group.groupIndex, labels[index]]));
    const marks: AnalysisControlMark[] = [];
    result.groups.forEach((group, index) => {
        const { groupIndex } = group;
        marks.push({ value: { kind: 'box-group', groupIndex }, label: labels[index], select: () => select(boxPlotSelection(result, groupIndex), false) });
        if (canShowDetails && group.outlierCount && group.fences) marks.push({
            value: { kind: 'box-outliers', groupIndex }, label: labels[index] + ' · 查看组内离群',
            select: () => select(boxPlotSelection(result, groupIndex, undefined, true), true),
        });
    });
    result.points.forEach((point, index) => marks.push({
        value: { kind: 'box-point', index }, label: groupLabels.get(point.groupIndex) + ' · ' + point.nativeValue,
        select: () => select(boxPlotSelection(result, point.groupIndex, point), false),
    }));
    return marks;
}

export function selectedBoxChoice(result: BIBoxPlotResult, selection: BIQuerySelection | null): CliRuntimeAnalysisChoice | null {
    const { group, pointIndex, outside } = boxPlotObservedSelection(result, selection);
    if (!group) return null;
    if (outside) return { kind: 'box-outliers', groupIndex: group.groupIndex };
    if (pointIndex >= 0) return { kind: 'box-point', index: pointIndex };
    return selection?.filters.every(filter => filter.operator === 'values') ? { kind: 'box-group', groupIndex: group.groupIndex } : null;
}
