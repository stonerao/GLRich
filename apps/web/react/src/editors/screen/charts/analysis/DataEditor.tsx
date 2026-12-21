import { useEffect, useMemo, useState } from 'react';
import { datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import { TableDataEditor } from '../DataEditor';
import { NativeJson } from '../families/Data';
import type { EditOption } from '../Fields';
import { analysisFields } from './fields';
import { analysisFieldKey, finishAnalysisDataEdit } from './model-edit';
import type { AnalysisKind } from './types';

export function AnalysisDataEditor({ kind, option, edit, modelSource = false, modelAliases = {}, remoteSource = modelSource, disabledJson = false }: { kind: AnalysisKind; option: DataRecord; edit: EditOption; modelSource?: boolean; modelAliases?: DataRecord; remoteSource?: boolean; disabledJson?: boolean }) {
    const fields = record(option.fields), gantt = record(option.ganttFields), graph = record(option.graphFields);
    const columns = [...new Set([
        ...analysisFields[kind].map(field => fields[field]),
        ...Array.isArray(option.dimensions) ? option.dimensions : [], ...Array.isArray(option.metrics) ? option.metrics : [],
        option.rowKey, ...kind === 'CohortMatrix' ? [option.cohortWindowField] : [],
        ...kind === 'GanttChart' ? Object.values(gantt) : [], ...kind === 'Graph' ? [graph.name, graph.parent] : []
    ].filter((field): field is string => typeof field === 'string' && Boolean(field)))];
    const identities = new Set([fields.entity, fields.category, fields.column, fields.status, fields.cohort, option.rowKey,
        ...Array.isArray(option.dimensions) ? option.dimensions : [], ...kind === 'GanttChart' ? [gantt.task] : [], ...kind === 'Graph' ? [graph.parent] : []]);
    const metrics = new Set([fields.value, fields.target, fields.lower, fields.upper, fields.denominator, fields.period,
        ...Array.isArray(option.metrics) ? option.metrics : [], ...kind === 'GanttChart' ? [gantt.progress] : []]);
    const cellTypes = Object.fromEntries(columns.map(field => [field, identities.has(field) ? 'identity' as const : metrics.has(field) ? 'number' as const : 'text' as const]));
    const structuredFields = kind === 'GanttChart' ? [gantt.resources, gantt.dependencies].filter((field): field is string => typeof field === 'string' && Boolean(field)) : [];
    const dataset = option.dataset, direct = Array.isArray(dataset), metadata = record(dataset);
    const sample = option.dataMode === 'sample', aliasesEnabled = modelSource && !sample;
    const preserveSample = sample && (remoteSource || option.analysisSourcePaused === true);
    const recordKey = (row: DataRecord, field: string) => analysisFieldKey(dataset, modelAliases, aliasesEnabled, field, key => Object.hasOwn(row, key));
    const source: unknown[] = direct ? dataset : Array.isArray(metadata.source) ? metadata.source : [];
    const projection = useMemo(() => datasetRows(dataset, aliasesEnabled), [dataset, aliasesEnabled]);
    const prefix = source.slice(0, projection.headerCount), rows = source.slice(projection.headerCount);
    const first = rows.find(row => row && typeof row === 'object'), hasArray = rows.some(Array.isArray);
    const detected = first ? Array.isArray(first) ? 'array' : 'object' : projection.headerCount ? 'array' : undefined;
    const [emptyShape, setEmptyShape] = useState<'array' | 'object'>(detected || 'object');
    const [emptyDimensions, setEmptyDimensions] = useState<string[]>(projection.dimensions);
    useEffect(() => { if (detected) setEmptyShape(detected); }, [detected]);
    useEffect(() => {
        if (hasArray && projection.dimensions.length) setEmptyDimensions(before => before.length === projection.dimensions.length && before.every((value, index) => value === projection.dimensions[index]) ? before : projection.dimensions);
    }, [hasArray, projection.dimensions]);
    const arrayMode = hasArray || !first && (detected === 'array' || emptyShape === 'array');
    if (arrayMode) {
        const dimensions = projection.dimensions.length ? projection.dimensions : emptyDimensions;
        const physicalFields = Object.fromEntries(columns.map(field => [field, analysisFieldKey(dataset, modelAliases, aliasesEnabled, field, key => dimensions.includes(key))]));
        const missing = columns.filter(field => !dimensions.includes(physicalFields[field]));
        const matchedFields = (dimension: string) => columns.filter(field => physicalFields[field] === dimension);
        const arrayCellTypes = Object.fromEntries(dimensions.map(dimension => {
            const types = [...new Set(matchedFields(dimension).map(field => cellTypes[field]))];
            return [dimension, types.length === 1 ? types[0] : 'preserve' as const];
        }));
        const arrayStructuredFields = dimensions.filter(dimension => {
            const matched = matchedFields(dimension);
            return matched.length > 0 && matched.every(field => structuredFields.includes(field));
        });
        const arrayRecordKey = (row: DataRecord, dimension: string) => {
            const matched = matchedFields(dimension);
            return matched.length === 1 ? recordKey(row, matched[0]) : dimension;
        };
        return <><p className="muted">按来源维度编辑数组行，保留原有表头与其它字段。{missing.length ? '部分配置字段不在来源维度中，请在“展示与统计”中调整映射。' : ''}</p>
            <TableDataEditor option={{ dataset: rows }} datasetMode="rows" fieldNames={dimensions} rowShape="array" pageSize={10} cellTypes={arrayCellTypes} structuredFields={arrayStructuredFields} recordFieldKey={arrayRecordKey} allowColumnEditing={false} showJsonEditor={false} edit={update => {
                const next = { dataset: structuredClone(rows) }; update(next);
                edit(draft => {
                    const nextSource = [...prefix, ...next.dataset];
                    draft.dataset = direct || draft.dataset == null ? nextSource : { ...record(draft.dataset), source: nextSource };
                    if (isCanonicalModelDataset(dataset)) markCanonicalModelDataset(draft.dataset);
                    finishAnalysisDataEdit(draft, preserveSample);
                });
            }} />
            <NativeJson option={option} disabled={disabledJson} edit={update => edit(draft => { update(draft); finishAnalysisDataEdit(draft, preserveSample); })} />
        </>;
    }
    return <TableDataEditor option={option} recordFields={columns} recordFieldKey={recordKey} pageSize={10} cellTypes={cellTypes} disabledJson={disabledJson}
        structuredFields={structuredFields}
        edit={update => edit(draft => { update(draft); finishAnalysisDataEdit(draft, preserveSample); })} />;
}
