import { useEffect, useState } from 'react';
import { Select } from '@w3d/ui';
import { recordIdentities } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { AnalysisFrame, useAnalysisStale } from '../../charts/analysis/Frame';
import { useAnalysisInteraction } from '../../charts/analysis/interaction';
import { useInsightValue } from '../../charts/analysis/scope';
import { recordCell } from '../../charts/analysis/records/model';
import { currentEntityRecord, entityChoices, resourceHref } from '../../monitor/entity-model';
import { ResourceLink } from './ResourceLink';
import { useTableSourceIdentity } from '../SourceStatus';
import type { BasicOption } from './types';

export function EntityDetail({ component, editing, interacting, dataState }: ScreenRendererProps) {
    const option = component.option as unknown as BasicOption, records = option.detailIdentity === 'record', identityField = records ? option.rowKey : option.fields.entity, normalized = { ...component, option: { ...component.option, selectionMode: records ? 'records' : 'entities' } }, interactive = !editing || Boolean(interacting), sourceIdentity = useTableSourceIdentity(component, dataState), data = useAnalysisInteraction(normalized, interactive, !editing, { publishRecordFilter: !records, dataState, preserveSelectionSource: sourceIdentity }), channel = useInsightValue(data.scope.channel(option.interactionScope, option.dataMode === 'sample')), [local, setLocal] = useState<{ value: unknown; source: string; basis: string; snapshot: string } | null>(null), stale = useAnalysisStale({ ...option, updatedAt: data.updatedAt }), noun = records ? '事件' : '实体';
    const currentLocal = local?.source === sourceIdentity && local.basis === data.selectionReset ? local : null;
    const values = option.interactionScope ? (records ? channel?.selection?.recordValues : channel?.selection?.entityValues) || [] : currentLocal ? [currentLocal.value] : [], choices = entityChoices(data.source, identityField, records ? option.detailLabelField || identityField : option.filterFields?.label || identityField), selected = values.length === 1 ? choices.find(item => Object.is(item.value, values[0]))?.key || '' : '', identities = records ? recordIdentities(data.source, identityField) : { error: '' }, current = currentEntityRecord(data.rows, identityField, option.fields.time, values, noun), row = current.row;
    const selectionDataset = dataState?.remote ? null : option.dataset;
    useEffect(() => setLocal(null), [component.id, data.selectionReset, sourceIdentity, identityField, selectionDataset, option.interactionScope, option.analysisMode, option.fields.entity, records]);
    useEffect(() => {
        if (!dataState?.remote || !currentLocal) return;
        if (option.interactionScope && (channel?.ownerId || channel?.sourceId) !== component.id) { setLocal(null); data.releaseSelection(); return; }
        if (dataState.loading && !dataState.error) return;
        const chosen = !dataState.error && !identities.error ? choices.find(item => Object.is(item.value, currentLocal.value)) : undefined;
        const selectedRows = chosen ? data.source.filter(item => Object.is(item[identityField], chosen.value)) : [];
        if (!chosen || !selectedRows.length) { setLocal(null); data.synchronizeSelection(null); return; }
        const snapshot = JSON.stringify([chosen.label, selectedRows.map(data.publicRow)]);
        if (snapshot === currentLocal.snapshot) return;
        if (!data.synchronizeSelection({ kind: 'rows', label: chosen.label, rows: selectedRows, value: chosen.value })) { setLocal(null); data.synchronizeSelection(null); return; }
        setLocal({ ...currentLocal, snapshot });
    }, [dataState?.remote, dataState?.loading, dataState?.error, currentLocal, channel, component.id, data.source, identityField, identities.error, option.interactionScope, option.detailLabelField, option.filterFields]);
    const message = dataState?.error || data.message || identities.error || current.error;
    return <AnalysisFrame option={option} subtitle={option.dataMode === 'sample' ? '示例数据' : stale ? '数据已过期' : ''} toolbar={<Select label={'详情' + noun} value={selected || 'none'} disabled={!interactive} options={[{ value: 'none', label: '请选择' + noun }, ...choices.map(item => ({ value: item.key, label: item.label }))]} onValueChange={key => { const chosen = choices.find(item => item.key === key), selectedRows = chosen ? data.source.filter(item => Object.is(item[identityField], chosen.value)) : []; if (data.select(chosen ? { kind: 'rows', label: chosen.label, rows: selectedRows, value: chosen.value } : null)) setLocal(chosen ? { value: chosen.value, source: sourceIdentity, basis: data.selectionReset, snapshot: dataState?.remote ? JSON.stringify([chosen.label, selectedRows.map(data.publicRow)]) : '' } : null); }} />}>
        {message ? <p role="status">{message}</p> : row && <div className="screen-table-record-scroll"><dl className="screen-table-detail-fields">{option.detailFields.filter(field => field.visible).map(field => <div key={field.field}><dt>{field.title || field.field}</dt><dd>{recordCell(row[field.field], field.field === option.fields.time, option.timeZone)}{field.unit && <small> {field.unit}</small>}</dd></div>)}</dl>{option.resourceFields.length > 0 && <section aria-label="关联资源"><h4>关联资源</h4><ul>{option.resourceFields.map(resource => { const href = resourceHref(row[resource.urlField], window.location.href); return <li key={resource.urlField}>{href ? <ResourceLink href={href} interactive={interactive}>{String(row[resource.nameField] ?? resource.title)}</ResourceLink> : <span>{resource.title}：{row[resource.urlField] ? '地址不可用' : '未关联'}</span>}</li>; })}</ul></section>}<p>{records ? '按事件标识显示原始记录' : '当前条件内的最新记录'} · {data.rows.filter(row => values.length === 1 && Object.is(row[identityField], values[0])).length} 条关联记录</p></div>}
    </AnalysisFrame>;
}
