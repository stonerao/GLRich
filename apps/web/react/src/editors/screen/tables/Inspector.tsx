import { useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import { findComponentById, locateComponents, record, type DataRecord } from '@w3d/screen-core';
import { PageAssetProvider } from '../../../api/assets/provider';
import type { ScreenInspectorProps } from '../types';
import { QuerySettings } from '../charts/analysis/query/Settings';
import { draftBiSource, pauseBiSource } from '../charts/analysis/query/draft-source';
import { sourceMode } from '../data/request';
import { tableComponent, tableDefaults } from './defaults';
import { TableFields, tableFieldLabel } from './Fields';
import { CardSlotsEditor } from './cards/Editor';
import type { CardListOption } from './cards/types';
import { analysisSample } from '../charts/analysis/samples';
import { RecordSettings } from './basic/settings/Records';
import { RecordDisplaySettings } from './basic/settings/RecordDisplay';
import { EntitySettings } from './basic/settings/Entity';
import { QualitySettings } from './basic/settings/Quality';
import { LegacySettings } from './basic/settings/Legacy';
import { LegacyListSettings } from './legacy/Settings';
import { LegacyTableData } from './legacy/StaticData';
import { ProSettings } from './pro/Settings';
import { CardSettings } from './cards/settings/Settings';

const isAnalysisMode = (mode: unknown) => ['records', 'detail', 'quality'].includes(String(mode));

export function TableInspector(input: ScreenInspectorProps) {
    return <PageAssetProvider><TableInspectorBody {...input} /></PageAssetProvider>;
}

function TableInspectorBody(input: ScreenInspectorProps) {
    const component = tableComponent(input.component), option = component.option, key = (component.key || component.chartConfig?.key) as keyof typeof tableDefaults, [error, setError] = useState('');
    const pendingFields = useRef(new Set<string>());
    const pending = (field: string, active: boolean) => { if (active) pendingFields.current.add(field); else pendingFields.current.delete(field); };
    useEffect(() => input.session.registerTransitionGuard((document, selection) => {
        if (!pendingFields.current.size) return;
        const before = input.session.getSnapshot(), previous = findComponentById(before.document, component.id), next = findComponentById(document, component.id);
        const selected = before.selection.length === 1 && before.selection[0] === component.id;
        if (!next || (previous?.key || previous?.chartConfig?.key) !== (next.key || next.chartConfig?.key) || (previous?.option.analysisMode ?? 'legacy') !== (next.option.analysisMode ?? 'legacy') || (selected && (selection.length !== 1 || selection[0] !== component.id))) {
            throw Error('请先保存或放弃表格中未完成的输入');
        }
    }), [input.session, component.id]);
    const edit = (update: (draft: DataRecord) => void, requestUpdate?: (draft: DataRecord) => void) => { try {
        const snapshot = input.session.getSnapshot(), location = locateComponents(snapshot.document).find(item => item.component.id === component.id);
        if (input.disabled || !location || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw Error('当前表格不可编辑，请等待当前操作完成。');
        const changed = input.session.updateComponent(component.id, draft => {
        const before = draft.option.dataMode; update(draft.option);
        if (draft.option.dataMode !== before) {
            if (['sample', 'pending'].includes(String(draft.option.dataMode))) draft.option.tableSourcePaused = true;
            else if (draft.option.dataMode === 'bound') delete draft.option.tableSourcePaused;
        }
        if (requestUpdate) { const request = record(draft.request); requestUpdate(request); draft.request = request; }
    }, { label: '修改表格配置' }); setError(''); return changed; } catch (reason) { setError(reason instanceof Error ? reason.message : '修改表格失败'); return false; } };
    const editSource = (update: (draft: DataRecord) => void, requestUpdate: (draft: DataRecord) => void) => edit(draft => {
        if (JSON.stringify(draft) !== JSON.stringify(input.component.option)) throw Error('组件配置已变化，请重新操作');
        update(draft);
    }, draft => {
        if (JSON.stringify(draft) !== JSON.stringify(record(component.request))) throw Error('数据来源已变化，请重新操作');
        requestUpdate(draft);
    });
    const defaults = tableDefaults[key].option;
    const fields = Object.entries(option).filter(([field]) => !['biQuery', 'valueFormatter', 'slots', 'cardWidth', 'tableSourcePaused', 'analysisSourcePaused'].includes(field) && !(key === 'TablesBasic' && ['analysisMode', 'columnLayout', 'columnTitles', 'columnPresentation', 'columnMigratedRender', 'rowExpansion'].includes(field)));
    const hasRequestSource = sourceMode(component.request) !== 0, hasQuery = key === 'TablesBasic' && option.analysisMode === 'records' && Boolean(record(option.biQuery).enabled);
    const genericSettings = fields.map(([field, value]) => value && typeof value === 'object' || Array.isArray(value) || field === 'dataset' ? <details key={field}><summary>{tableFieldLabel(field)}</summary><TableFields value={value} path={field} template={record(defaults)[field]} disabled={input.disabled} change={value => edit(draft => { draft[field] = value; })} /></details> : <TableFields key={field} value={value} path={field} disabled={input.disabled} change={value => edit(draft => { draft[field] = value; if (field === 'dataMode' && value === 'pending') { draft.dataset = null; draft.updatedAt = ''; } })} />);
    const showStaticData = key !== 'TablesBasic' || !isAnalysisMode(option.analysisMode);
    const paused = option.tableSourcePaused === true;
    const dataStatus = paused ? (option.dataMode === 'sample' ? '示例数据' : '待接入') + (hasRequestSource || hasQuery ? ' · 已暂停取数' : '') : '';
    const dataActions = !input.disabled && <Menu><MenuTrigger asChild>
        <IconButton label="表格数据操作" size="sm" variant="ghost"><Ellipsis size={16} aria-hidden="true" /></IconButton>
    </MenuTrigger><MenuContent align="end">
        <MenuItem onSelect={() => edit(draft => { draft.dataset = key === 'TablesBasic' && isAnalysisMode(draft.analysisMode) ? analysisSample('PivotTable') : structuredClone(defaults.dataset); draft.dataMode = 'sample'; draft.tableSourcePaused = true; draft.updatedAt = ''; })}>载入示例</MenuItem>
        <MenuItem onSelect={() => edit(draft => { draft.dataset = null; draft.dataMode = 'pending'; draft.tableSourcePaused = true; draft.updatedAt = ''; })}>设为待接入</MenuItem>
        {paused && <MenuItem disabled={!hasRequestSource && !hasQuery && option.dataset == null} onSelect={() => edit(draft => { draft.dataMode = 'bound'; delete draft.tableSourcePaused; })}>{hasRequestSource ? '启用数据来源' : hasQuery ? '启用查询' : '使用当前数据'}</MenuItem>}
    </MenuContent></Menu>;
    return <div className="screen-table-inspector">
        {!showStaticData && (dataStatus || dataActions) && <div className="screen-table-data-summary">
            <strong>表格数据</strong>{dataStatus && <small role="status">{dataStatus}</small>}{dataActions}
        </div>}
        <fieldset disabled={input.disabled} className="screen-table-settings">
        {key === 'TablesBasic' && <TableFields path="analysisMode" value={option.analysisMode} change={value => edit(draft => { if (draft.analysisMode === 'records' && value !== 'records') pauseBiSource(draft); draft.analysisMode = value; })} />}
        {key === 'TablesBasic' && option.analysisMode !== 'records' && draftBiSource(option)?.local && <p role="status" className="muted">切换前的数据和来源保存在草稿中。切回明细模式后，可在“服务端 BI 查询”中恢复。</p>}
        {key === 'TablesBasic' && option.analysisMode === 'records' && <QuerySettings kind="TablesBasic" option={option} request={record(component.request)} edit={edit} editSource={editSource} />}
        {key === 'TablesBasic' && (option.analysisMode === 'records' ? <RecordSettings option={option} edit={edit}
            columnSettings={<RecordDisplaySettings id={component.id} option={option} session={input.session} edit={edit} disabled={input.disabled} pending={pending} />} />
            : option.analysisMode === 'detail' ? <EntitySettings option={option} edit={edit} />
            : option.analysisMode === 'quality' ? <QualitySettings option={option} edit={edit} />
            : <LegacySettings component={component} session={input.session} edit={edit} pending={pending} />)}
        {(key === 'TableList' || key === 'TableScrollBoard') && <LegacyListSettings kind={key} option={option} edit={edit} disabled={input.disabled} />}
        </fieldset>
        {showStaticData && <LegacyTableData key={component.id} component={component} kind={key} edit={edit} session={input.session}
            disabled={input.disabled} pending={pending} actions={dataActions} status={dataStatus} error={error} />}
        <fieldset disabled={input.disabled} className="screen-table-settings">
        {key === 'TableScrollBoardPro' && <ProSettings input={input} option={option} edit={edit} />}
        {key === 'DataCardList' && <CardSettings input={input} option={option} edit={edit} />}
        <details><summary>高级表格配置</summary>{genericSettings}</details>
        {key === 'DataCardList' && <details><summary>卡片槽位</summary><CardSlotsEditor input={input} option={option as unknown as CardListOption} edit={edit} /></details>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
    </div>;
}
