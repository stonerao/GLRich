import { useRef, useState } from 'react';
import { Button, FieldRow, Input, Select } from '@w3d/ui';
import { findComponentById, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { useComponentPreview, useCurrentComponentPreviewReader, useCurrentComponentSource, usePageControlContext } from '../../data/provider';
import { tableComponent } from '../defaults';
import { addBasicStaticColumn, removeBasicStaticColumn } from './static-columns';
import { basicColumnLayout, setBasicColumnLayout } from './column-layout';
import { basicColumnTitle, setBasicColumnTitle } from './column-titles';
import { basicColumnSortIconMode, basicColumnSortMode, setBasicColumnSortIconMode, setBasicColumnSortMode, type BasicColumnSortIconMode, type BasicColumnSortMode } from './column-sort-mode';
import { basicColumnFilterMode, setBasicColumnFilterMode, type BasicColumnFilterMode } from './column-filter-mode';
import { basicColumnRowSpanMode, hasLegacyColumnSpan, setBasicColumnRowSpanMode, type BasicColumnRowSpanMode } from './column-row-span';
import { basicLeafColumns } from './columns';
import { GuardedInput, sameEditSnapshot, type EditFailure, type EditSnapshot } from './GuardedInput';
import { basicColumnView, columnEditSnapshot, missingEditSnapshot, rowControlEditSnapshot, rowExpansionEditSnapshot, type ColumnSetting, type EditableColumn, type OptionEdit } from './column-edit';
import { PresentationDialog } from './PresentationDialog';
import { RowExpansionDialog } from './RowExpansionDialog';
import { RowRuleDialog } from './RowRuleDialog';
import { patchBasicColumnPresentation } from './presentation';
import { basicRowExpansion, patchBasicRowExpansion } from './row-expansion';
import { basicDisplayRuleFields, isBasicRowControlContainer, setBasicRowRule, type BasicRowRuleKind } from './row-rule';
import { basicLegacyCallbacks, duplicateBasicColumnKeys, hasBasicDataFilter } from './migration-diagnostics';
import { setBasicSavedLegacyRender } from './legacy-render-migration';
import { setBasicSavedLegacySort } from './legacy-sort-migration';
import { LegacyCallbackReview } from './LegacyCallbackReview';

const callbacksFor = (dataset: unknown, option: DataRecord) => basicLegacyCallbacks(dataset, option.columnPresentation, option.rowExpansion, option.columnTitles, option.columnSort, option.columnFilter, option.columnRowSpan, option.columnMigratedRender, option.rowControl, option.columnSortIcon, option.columnMigratedSort);

export function BasicStaticColumns({ component, modelSource, edit, changeDataset, session, disabled, pending }: { component: ScreenComponent; modelSource: boolean; edit: OptionEdit; changeDataset: (update: (dataset: unknown) => unknown) => boolean; session?: ScreenSession; disabled?: boolean; pending?(field: string, active: boolean): void }) {
    const [name, setName] = useState(''), [nameError, setNameError] = useState(''), nameBase = useRef<unknown[] | null>(null), key = name.trim();
    const preview = useComponentPreview(component), currentSource = useCurrentComponentSource(component), readPreview = useCurrentComponentPreviewReader(), context = usePageControlContext(), global = context?.document.requestGlobalConfig ?? session?.getSnapshot().document.requestGlobalConfig;
    const view = basicColumnView(component, global, { ...preview, available: preview.available && (!preview.remote || Boolean(currentSource)) }), { local, aliases, available } = view;
    const [pendingKeys, setPendingKeys] = useState<string[]>([]), [actionError, setActionError] = useState(''), pendingFields = useRef(new Map<string, Set<string>>()), lastColumns = useRef(new Map<string, EditableColumn>());
    const [presentation, setPresentation] = useState<{ field: string; value: unknown; expected: EditSnapshot } | null>(null);
    const [expansion, setExpansion] = useState<{ value: unknown; expected: EditSnapshot } | null>(null);
    const [rowRule, setRowRule] = useState<{ kind: BasicRowRuleKind; value: unknown; expected: EditSnapshot } | null>(null);
    view.columns.forEach((column, field) => lastColumns.current.set(field, column));
    for (const field of lastColumns.current.keys()) if (!view.columns.has(field) && !pendingFields.current.has(field)) lastColumns.current.delete(field);
    const columns = new Map(view.columns);
    pendingKeys.forEach(field => { const prior = lastColumns.current.get(field); if (!columns.has(field) && prior) columns.set(field, { ...prior, local: false, current: false }); });
    const nameScope = [component.option.dataset, component.option.dataMode, component.option.tableSourcePaused, component.request, global, modelSource];
    const markPending = (field: string, setting: string, active: boolean) => {
        const next = pendingFields.current.get(field) || new Set<string>();
        if (active) next.add(setting); else next.delete(setting);
        if (next.size) pendingFields.current.set(field, next); else pendingFields.current.delete(field);
        pending?.(JSON.stringify(['column', field, setting]), active);
        setPendingKeys([...pendingFields.current.keys()]);
    };
    const live = () => {
        const document = session?.getSnapshot().document || context?.document, saved = session ? findComponentById(document!, component.id) : component;
        if (!saved || (saved.key || saved.chartConfig?.key) !== 'TablesBasic') return null;
        const current = tableComponent(saved), liveGlobal = document?.requestGlobalConfig;
        const livePreview = readPreview(current);
        return { component: current, global: liveGlobal, view: basicColumnView(current, liveGlobal, livePreview), preview: livePreview };
    };
    const rendered = (field: string, setting: ColumnSetting) => columnEditSnapshot(component, global, view, field, setting);
    const current = (field: string, setting: ColumnSetting) => {
        const state = live(); return state ? columnEditSnapshot(state.component, state.global, state.view, field, setting) : missingEditSnapshot;
    };
    const apply = (field: string, setting: ColumnSetting, expected: EditSnapshot, update: Parameters<OptionEdit>[0], unchanged?: (state: NonNullable<ReturnType<typeof live>>, column: EditableColumn) => boolean): EditFailure | null => {
        const state = live(), actual = state ? columnEditSnapshot(state.component, state.global, state.view, field, setting) : missingEditSnapshot, column = state?.view.columns.get(field);
        if (!state || !column || !actual.available) return { message: '此字段已不在当前表格中，输入已保留。', retry: true };
        if (setting === 'presentation' && state.view.available && !column.local && !column.current) return { message: '此字段已不在当前表格中，输入已保留。', retry: true };
        if (!sameEditSnapshot(expected, actual)) return { message: '列配置或数据来源已变化，请核对当前值。', retry: true };
        if (unchanged?.(state, column)) return null;
        return edit(update) === false ? { message: '当前页面未接受修改，请检查页面状态后重试。', retry: true } : null;
    };
    const nameUnavailable = !key || local.some(column => column.key === key);
    const clearName = () => { nameBase.current = null; setName(''); setNameError(''); pending?.('new-column', false); };
    const addName = () => {
        if (changeDataset(dataset => addBasicStaticColumn(dataset, modelSource, key))) clearName();
    };
    const callbackDataset = available ? preview.component.option.dataset : component.option.dataset, callbacks = callbacksFor(callbackDataset, component.option), duplicates = duplicateBasicColumnKeys(callbackDataset), filterScript = hasBasicDataFilter(component);
    const callbackDimensions = record(callbackDataset).dimensions, legacyColumnSpan = Array.isArray(callbackDimensions) && hasLegacyColumnSpan(basicLeafColumns(callbackDimensions).map(record));
    const automaticItems = callbacks.filter(item => {
        const column = item.field ? view.columns.get(item.field) : undefined;
        return item.automaticRender && item.field && !duplicates.has(item.field) && column && (!available || column.local || column.current);
    });
    const saveAutomatic = (item: typeof callbacks[number]) => {
        if (!item.field || !item.automaticRender) return;
        const field = item.field, state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset, column = state?.view.columns.get(field);
        if (!state || !column || state.preview.remote && !state.view.available || state.view.available && !column.local && !column.current || duplicateBasicColumnKeys(dataset).has(field)) { setActionError('当前数据或字段已变化，请刷新后重试。'); return; }
        const option = state.component.option, fresh = callbacksFor(dataset, option).find(value => value.id === item.id && value.field === field);
        if (!fresh?.automaticRender || JSON.stringify(fresh.automaticRender) !== JSON.stringify(item.automaticRender)) { setActionError('旧列代码或显示配置已变化，请核对后重试。'); return; }
        const failure = apply(field, 'migrated', rendered(field, 'migrated'), draft => setBasicSavedLegacyRender(draft, field, item.automaticRender));
        setActionError(failure?.message || '');
    };
    const saveAllAutomatic = () => {
        const state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset;
        if (!state || state.preview.remote && !state.view.available) { setActionError('当前数据尚未就绪，请刷新后重试。'); return; }
        const option = state.component.option, fresh = callbacksFor(dataset, option);
        const currentDuplicates = duplicateBasicColumnKeys(dataset);
        for (const item of automaticItems) {
            const field = item.field!, currentItem = fresh.find(value => value.id === item.id && value.field === field), column = state.view.columns.get(field);
            if (!column || currentDuplicates.has(field) || state.view.available && !column.local && !column.current || !sameEditSnapshot(rendered(field, 'migrated'), columnEditSnapshot(state.component, state.global, state.view, field, 'migrated')) || !currentItem?.automaticRender || JSON.stringify(currentItem.automaticRender) !== JSON.stringify(item.automaticRender)) {
                setActionError('列配置或数据来源已变化，请核对后重试。'); return;
            }
        }
        const saved = edit(draft => automaticItems.forEach(item => setBasicSavedLegacyRender(draft, item.field!, item.automaticRender)));
        setActionError(saved === false ? '当前页面未接受修改，请检查页面状态后重试。' : '');
    };
    const openPresentation = (field: string) => { markPending(field, 'presentation-dialog', true); setPresentation({ field, value: record(component.option.columnPresentation)[field], expected: rendered(field, 'presentation') }); };
    const openExpansion = () => { pending?.('row-expansion', true); setExpansion({ value: component.option.rowExpansion, expected: rowExpansionEditSnapshot(component, global, view) }); };
    const openRowRule = (kind: BasicRowRuleKind) => { pending?.('row-rule-' + kind, true); setRowRule({ kind, value: record(component.option.rowControl)[kind], expected: rowControlEditSnapshot(component, global, view) }); };
    const saveAutomaticRow = (item: typeof callbacks[number]) => {
        if (!item.field || !item.rowRuleKind || !item.automaticRowRule) return;
        const field = item.field, state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset, column = state?.view.columns.get(field);
        if (!state || !column || state.preview.remote && !state.view.available || state.view.available && !column.local && !column.current || duplicateBasicColumnKeys(dataset).has(field)) { setActionError('当前数据或字段已变化，请刷新后重试。'); return; }
        const option = state.component.option, fresh = callbacksFor(dataset, option).find(value => value.id === item.id && value.field === field);
        if (!fresh?.automaticRowRule || fresh.rowRuleKind !== item.rowRuleKind || JSON.stringify(fresh.automaticRowRule) !== JSON.stringify(item.automaticRowRule)) { setActionError('旧列代码或行条件已变化，请核对后重试。'); return; }
        const failure = apply(field, 'rowRule', rendered(field, 'rowRule'), draft => setBasicRowRule(draft, item.rowRuleKind!, item.automaticRowRule));
        setActionError(failure?.message || '');
    };
    const saveAutomaticSort = (item: typeof callbacks[number]) => {
        if (!item.field || !item.automaticSort) return;
        const field = item.field, state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset, column = state?.view.columns.get(field);
        if (!state || !column || state.preview.remote && !state.view.available || state.view.available && !column.local && !column.current || duplicateBasicColumnKeys(dataset).has(field)) { setActionError('当前数据或字段已变化，请刷新后重试。'); return; }
        const fresh = callbacksFor(dataset, state.component.option).find(value => value.id === item.id && value.field === field);
        if (!fresh?.automaticSort || JSON.stringify(fresh.automaticSort) !== JSON.stringify(item.automaticSort)) { setActionError('旧排序代码或配置已变化，请核对后重试。'); return; }
        const failure = apply(field, 'sortMigration', rendered(field, 'sortMigration'), draft => setBasicSavedLegacySort(draft, field, item.automaticSort));
        setActionError(failure?.message || '');
    };
    const expansionColumns = [...view.columns.values()].filter(column => column.type === 'expand' && (available ? column.current : column.local));
    const selectionColumns = [...view.columns.values()].filter(column => column.type === 'selection' && (available ? column.current : column.local));
    const expansionFields = [...view.columns.values()].filter(column => !['selection', 'expand'].includes(String(column.type))).map(column => ({ key: column.key, title: basicColumnTitle(column.key, column.title, component.option.columnTitles), available: available && column.current && !duplicates.has(column.key) }));
    const pendingCallbacks = callbacks.filter(item => item.field && duplicates.has(item.field) || item.unknownSaved || !item.replaced).length + Number(filterScript);
    const setRowSpan = (field: string, mode: BasicColumnRowSpanMode) => {
        const state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset, dimensions = record(dataset).dimensions;
        if (mode === 'equal' && Array.isArray(dimensions) && hasLegacyColumnSpan(basicLeafColumns(dimensions).map(record))) { setActionError('当前存在旧合并列代码，请先处理后再启用相同值合并。'); return; }
        const failure = apply(field, 'rowSpan', rendered(field, 'rowSpan'), draft => setBasicColumnRowSpanMode(draft, field, mode)); setActionError(failure?.message || '');
    };
    return <>{(callbacks.length > 0 || filterScript || preview.remote && !available) && <details><summary>旧列代码（{callbacks.length + Number(filterScript)} 项，待核对 {pendingCallbacks} 项）</summary><p className="muted">这里列出当前数据中可识别的旧代码，可逐项查看并配置替换方式。来源代码仍保留；动态生成的列和其他行为需要结合数据来源核对。</p>
        {filterScript && <LegacyCallbackReview label="数据处理脚本" location="表格数据设置 · filter" source={String(component.filter)} status="可能生成或修改列，需人工核对" serialized />}
        {automaticItems.length > 0 && <div><p className="muted">保存后使用当前识别出的规则，来源代码变化不会自动更新；可撤销或清除转换。{automaticItems.some(item => ['element', 'atom', 'branch'].includes(item.automaticRender?.kind || '')) && '节点和条件分支按 Vue h、NTag 和 NText 约定转换，请核对实际显示。'}</p><Button size="sm" disabled={disabled || Boolean(presentation || expansion) || preview.remote && !available} onClick={saveAllAutomatic}>保存全部可识别显示（{automaticItems.length}）</Button></div>}
        {callbacks.map(item => {
            const field = item.field, column = field ? view.columns.get(field) : undefined, duplicate = Boolean(field && duplicates.has(field));
            const locked = disabled || Boolean(presentation || expansion || rowRule) || duplicate || !column || preview.remote && !available || available && !column.local && !column.current;
            const status = duplicate ? '字段重复，请先区分' : item.unknownSaved ? '已保存的配置暂不支持，需核对' : item.saved ? '已保存转换，旧代码仍保留' : item.replaced ? ['render', 'renderExpand'].includes(item.hook) ? '显示已替换，旧代码仍保留' : '已使用声明式配置，旧代码仍保留' : item.automaticRowRule ? '可转换为行条件，旧代码仍保留' : item.automaticSort ? '已识别排序规则，可保存转换' : item.automatic ? '已自动识别并显示，旧代码仍保留' : item.serialized ? '保存的是字符串，需人工核对' : '需核对';
            return <LegacyCallbackReview key={item.id} label={item.label} location={item.location} source={item.source} status={status} serialized={item.serialized}>
                {automaticItems.includes(item) && <Button size="sm" variant="ghost" aria-label={'保存列转换 ' + field} disabled={locked} onClick={() => saveAutomatic(item)}>保存此列转换</Button>}
                {item.automaticSort && field && !duplicate && <Button size="sm" variant="ghost" aria-label={'保存排序转换 ' + field} disabled={locked} onClick={() => saveAutomaticSort(item)}>保存排序转换</Button>}
                {item.automaticRowRule && field && !duplicate && <Button size="sm" variant="ghost" disabled={locked} onClick={() => saveAutomaticRow(item)}>保存行条件转换</Button>}
                {item.rowRuleKind && field && !duplicate && <Button size="sm" variant="ghost" disabled={locked} onClick={() => openRowRule(item.rowRuleKind!)}>配置行条件</Button>}
                {item.hook === 'render' && field && column && !duplicate && !['selection', 'expand'].includes(String(column.type)) && <Button size="sm" variant="ghost" disabled={locked} onClick={() => openPresentation(field)}>配置此列显示</Button>}
                {item.hook === 'renderExpand' && field && column?.type === 'expand' && <Button size="sm" variant="ghost" disabled={locked || expansionColumns.length !== 1} onClick={openExpansion}>配置展开行内容</Button>}
                {field && column && ['sorter', 'sorter.compare'].includes(item.hook) && <FieldRow label="排序方式"><Select label={'排序方式 ' + item.location} value={basicColumnSortMode(component.option.columnSort, field)} disabled={locked} options={[{ value: 'source', label: '跟随来源排序' }, { value: 'default', label: '按字段值排序' }, { value: 'disabled', label: '关闭排序' }]} onValueChange={value => { const failure = apply(field, 'sort', rendered(field, 'sort'), draft => setBasicColumnSortMode(draft, field, value as BasicColumnSortMode)); setActionError(failure?.message || ''); }} /></FieldRow>}
                {field && column && ['renderSorter', 'renderSorterIcon'].includes(item.hook) && <FieldRow label="排序图标"><Select label={'排序图标 ' + item.location} value={basicColumnSortIconMode(component.option.columnSortIcon, field)} disabled={locked} options={[{ value: 'source', label: '跟随来源图标' }, { value: 'default', label: '使用平台图标' }]} onValueChange={value => { const failure = apply(field, 'sortIcon', rendered(field, 'sortIcon'), draft => setBasicColumnSortIconMode(draft, field, value as BasicColumnSortIconMode)); setActionError(failure?.message || ''); }} /></FieldRow>}
                {field && column && ['filter', 'renderFilter', 'renderFilterIcon', 'renderFilterMenu'].includes(item.hook) && <FieldRow label="筛选方式"><Select label={'筛选方式 ' + item.location} value={basicColumnFilterMode(component.option.columnFilter, field)} disabled={locked} options={[{ value: 'source', label: '跟随来源筛选' }, { value: 'exact', label: '按字段值精确筛选' }, { value: 'contains', label: '按字段值包含筛选' }, { value: 'disabled', label: '关闭筛选' }]} onValueChange={value => { const failure = apply(field, 'filter', rendered(field, 'filter'), draft => setBasicColumnFilterMode(draft, field, value as BasicColumnFilterMode)); setActionError(failure?.message || ''); }} /></FieldRow>}
                {field && column && item.hook === 'rowSpan' && <FieldRow label="合并行"><Select label={'合并行 ' + item.location} value={basicColumnRowSpanMode(component.option.columnRowSpan, field)} disabled={locked} options={[{ value: 'source', label: '跟随来源' }, { value: 'equal', label: '合并相邻相同值', disabled: legacyColumnSpan }, { value: 'disabled', label: '不合并行' }]} onValueChange={value => setRowSpan(field, value as BasicColumnRowSpanMode)} /></FieldRow>}
            </LegacyCallbackReview>;
        })}
        {!available && preview.remote && <p className="muted">数据来源尚未就绪，动态生成的列尚未列出。</p>}
    </details>}{actionError && <p role="alert" className="form-error">{actionError}</p>}<details><summary>静态数据字段与列布局</summary>
        <p className="muted">添加或删除静态字段只影响静态数据，可通过撤销恢复。删除列时，其他列仍引用的数据会保留。列布局按字段保存，远程数据刷新后仍生效。</p>
        {preview.remote && !available && <p role="status" className="muted">当前数据尚未加载；可先配置静态字段、模型映射和已保存的列布局。</p>}
        <div className="chart-data-actions"><Input aria-label="新表格字段名称" placeholder="字段名称" value={name} data-mogl-escape-cancel="" data-mogl-pending-input={name ? '' : undefined} onChange={event => {
            const value = event.target.value;
            if (!value) { nameBase.current = null; setNameError(''); } else if (!nameBase.current) nameBase.current = nameScope;
            setName(value); pending?.('new-column', Boolean(value));
        }} onKeyDown={event => { if (event.key === 'Escape') { clearName(); event.stopPropagation(); } }} />
            <Button disabled={nameUnavailable} onClick={() => {
                if (!nameBase.current || nameScope.some((value, index) => !Object.is(value, nameBase.current?.[index]))) { setNameError('表格数据或来源已变化，字段名称仍保留，请核对当前数据后确认'); return; }
                addName();
            }}>添加表格字段</Button>{name && <Button size="sm" variant="ghost" aria-label="放弃字段名称" onClick={clearName}>放弃</Button>}</div>
        {nameError && <div><p role="alert" className="form-error">{nameError}</p><Button size="sm" variant="secondary" disabled={nameUnavailable} onClick={addName}>按当前数据添加</Button></div>}
        <div><Button size="sm" disabled={expansionColumns.length > 1 || expansionColumns.some(column => duplicates.has(column.key)) || Boolean(presentation || expansion)} onClick={openExpansion}>配置展开行内容</Button>{expansionColumns.length > 1 && <p className="muted">存在多个展开列，请先保留一个展开列。</p>}{expansionColumns.length === 0 && <p className="muted">选择字段详情后，表格会自动显示展开按钮；数据来源和记录保持原样。</p>}</div>
        <div className="chart-data-actions"><Button size="sm" disabled={disabled || selectionColumns.length !== 1 || selectionColumns.some(column => duplicates.has(column.key)) || Boolean(presentation || expansion || rowRule)} onClick={() => openRowRule('selection')}>配置行选择条件</Button>
            <Button size="sm" disabled={disabled || expansionColumns.length > 1 || expansionColumns.some(column => duplicates.has(column.key)) || !expansionColumns.length && !basicRowExpansion(component.option.rowExpansion) || Boolean(presentation || expansion || rowRule)} onClick={() => openRowRule('expand')}>配置行展开条件</Button></div>
        {[...columns.values()].map(column => {
            const ghost = !view.columns.has(column.key), missingPresentationField = available && !column.local && !column.current;
            const layout = basicColumnLayout(column.key, column, component.option.columnLayout), fixed = typeof layout.fixed === 'string' && layout.fixed ? layout.fixed : 'none';
            const title = basicColumnTitle(column.key, column.title, component.option.columnTitles), hasTitle = Object.hasOwn(record(component.option.columnTitles), column.key);
            const options = [{ value: 'none', label: '不固定' }, { value: 'left', label: '左侧固定' }, { value: 'right', label: '右侧固定' }];
            if (!options.some(item => item.value === fixed)) options.push({ value: fixed, label: '当前：' + fixed });
            const numeric = typeof layout.width === 'number' ? layout.width : typeof layout.width === 'string' && /^\d+(?:\.\d+)?$/.test(layout.width) ? Number(layout.width) : null;
            const overrides = record(component.option.columnLayout), saved = Object.hasOwn(overrides, column.key) ? record(overrides[column.key]) : {};
            const resize = saved.resizable === true ? 'on' : saved.resizable === false ? 'off' : 'source';
            const set = (patch: { fixed?: unknown; width?: unknown; resizable?: boolean } | null, setting: ColumnSetting) => {
                const failure = apply(column.key, setting, rendered(column.key, setting), draft => setBasicColumnLayout(draft, column.key, patch));
                setActionError(failure?.message || '');
            };
            return <div key={column.key}><div className="chart-data-actions"><span>{title}（{column.key}）</span>
                {column.current && preview.remote && <span className="muted">当前数据字段</span>}
                {ghost ? <span className="muted">字段已移除，未提交的输入保留在此</span> : column.local ? <Button size="sm" variant="ghost" aria-label={'删除表格字段 ' + column.key} disabled={local.length <= 1} onClick={() => changeDataset(dataset => removeBasicStaticColumn(dataset, modelSource, column.key, aliases))}>删除静态字段</Button> : !column.current && <span className="muted">{Object.hasOwn(record(component.option.columnLayout), column.key) ? '已保存布局' : hasTitle ? '已保存标题' : Object.hasOwn(record(component.option.columnPresentation), column.key) ? '已保存显示配置' : Object.hasOwn(record(component.option.columnMigratedRender), column.key) ? '已保存列转换' : Object.hasOwn(record(component.option.columnSort), column.key) ? '已保存排序配置' : Object.hasOwn(record(component.option.columnFilter), column.key) ? '已保存筛选配置' : Object.hasOwn(record(component.option.columnRowSpan), column.key) ? '已保存合并配置' : '数据模型字段'}</span>}</div>
                <details><summary>{title || column.key} 列设置</summary>
                {!['selection', 'expand'].includes(String(column.type)) && <><Button size="sm" disabled={ghost || missingPresentationField || duplicates.has(column.key) || Boolean(presentation || expansion)} aria-label={'配置列显示 ' + column.key} onClick={() => openPresentation(column.key)}>配置列显示</Button>{duplicates.has(column.key) && <p className="muted">存在重复字段，请先区分后配置列显示。</p>}{missingPresentationField && <p className="muted">当前数据没有此字段，已保存的列显示配置仍保留。</p>}</>}
                {Object.hasOwn(record(component.option.columnMigratedRender), column.key) && <><p className="muted">已保存的转换按当前字段规则显示；列显示配置优先。清除后恢复来源并继续自动识别。</p><Button size="sm" variant="ghost" aria-label={'清除列转换 ' + column.key} disabled={disabled || ghost} onClick={() => { const failure = apply(column.key, 'migrated', rendered(column.key, 'migrated'), draft => setBasicSavedLegacyRender(draft, column.key, null)); setActionError(failure?.message || ''); }}>清除列转换</Button></>}
                <FieldRow label="列标题"><GuardedInput label={'列标题 ' + column.key} value={title} rendered={rendered(column.key, 'title')} current={() => current(column.key, 'title')}
                    pending={active => markPending(column.key, 'title', active)} commit={(value, expected) => apply(column.key, 'title', expected, draft => setBasicColumnTitle(draft, column.key, value), (state, next) => basicColumnTitle(column.key, next.title, state.component.option.columnTitles) === value)} /></FieldRow>
                <Button size="sm" variant="ghost" disabled={ghost || !hasTitle} aria-label={'恢复原标题 ' + column.key} onClick={() => { const failure = apply(column.key, 'title', rendered(column.key, 'title'), draft => setBasicColumnTitle(draft, column.key, null)); setActionError(failure?.message || ''); }}>恢复原标题</Button>
                {!['selection', 'expand'].includes(String(column.type)) && <FieldRow label="排序方式"><Select label={'排序方式 ' + column.key} value={basicColumnSortMode(component.option.columnSort, column.key)} disabled={disabled || ghost || missingPresentationField || duplicates.has(column.key)} options={[
                    { value: 'source', label: '跟随来源排序' }, { value: 'default', label: '按字段值排序' }, { value: 'disabled', label: '关闭排序' }
                ]} onValueChange={value => { const failure = apply(column.key, 'sort', rendered(column.key, 'sort'), draft => setBasicColumnSortMode(draft, column.key, value as BasicColumnSortMode)); setActionError(failure?.message || ''); }} /></FieldRow>}
                {Object.hasOwn(record(component.option.columnMigratedSort), column.key) && <><p className="muted">已保存排序转换；排序方式选择“跟随来源”时生效。清除后重新识别来源代码。</p><Button size="sm" variant="ghost" aria-label={'清除排序转换 ' + column.key} disabled={disabled || ghost} onClick={() => { const failure = apply(column.key, 'sortMigration', rendered(column.key, 'sortMigration'), draft => setBasicSavedLegacySort(draft, column.key, null)); setActionError(failure?.message || ''); }}>清除排序转换</Button></>}
                {!['selection', 'expand'].includes(String(column.type)) && <FieldRow label="排序图标"><Select label={'排序图标 ' + column.key} value={basicColumnSortIconMode(component.option.columnSortIcon, column.key)} disabled={disabled || ghost || missingPresentationField || duplicates.has(column.key)} options={[
                    { value: 'source', label: '跟随来源图标' }, { value: 'default', label: '使用平台图标' }
                ]} onValueChange={value => { const failure = apply(column.key, 'sortIcon', rendered(column.key, 'sortIcon'), draft => setBasicColumnSortIconMode(draft, column.key, value as BasicColumnSortIconMode)); setActionError(failure?.message || ''); }} /></FieldRow>}
                {!['selection', 'expand'].includes(String(column.type)) && <><FieldRow label="筛选方式"><Select label={'筛选方式 ' + column.key} value={basicColumnFilterMode(component.option.columnFilter, column.key)} disabled={disabled || ghost || missingPresentationField || duplicates.has(column.key)} options={[
                    { value: 'source', label: '跟随来源筛选' }, { value: 'exact', label: '按字段值精确筛选' }, { value: 'contains', label: '按字段值包含筛选' }, { value: 'disabled', label: '关闭筛选' }
                ]} onValueChange={value => { const failure = apply(column.key, 'filter', rendered(column.key, 'filter'), draft => setBasicColumnFilterMode(draft, column.key, value as BasicColumnFilterMode)); setActionError(failure?.message || ''); }} /></FieldRow>
                {['exact', 'contains'].includes(basicColumnFilterMode(component.option.columnFilter, column.key)) && <p className="muted">筛选选项来自当前数据的文本、数值、布尔及空值；对象和数组不生成选项。</p>}</>}
                {!['selection', 'expand'].includes(String(column.type)) && <><FieldRow label="合并行"><Select label={'合并行 ' + column.key} value={basicColumnRowSpanMode(component.option.columnRowSpan, column.key)} disabled={disabled || ghost || missingPresentationField || duplicates.has(column.key)} options={[
                    { value: 'source', label: '跟随来源' }, { value: 'equal', label: '合并相邻相同值', disabled: legacyColumnSpan }, { value: 'disabled', label: '不合并行' }
                ]} onValueChange={value => setRowSpan(column.key, value as BasicColumnRowSpanMode)} /></FieldRow>
                {basicColumnRowSpanMode(component.option.columnRowSpan, column.key) === 'equal' && <p className="muted">只合并当前页、同层级且相邻的非空文本、有限数字和布尔值；展开详情处会断开。{legacyColumnSpan && '当前存在旧合并列代码，请先处理后再启用相同值合并。'}</p>}</>}
                <FieldRow label="固定位置"><Select label={'固定位置 ' + column.key} value={fixed} options={options} disabled={ghost} onValueChange={value => set({ fixed: value === 'none' ? undefined : value }, 'fixed')} /></FieldRow>
                <FieldRow label="列宽"><GuardedInput numeric label={'列宽 ' + column.key} value={numeric === null ? '' : String(numeric)} rendered={rendered(column.key, 'width')} current={() => current(column.key, 'width')}
                    pending={active => markPending(column.key, 'width', active)} commit={(value, expected) => {
                        const parsed = value.trim() ? Number(value) : undefined;
                        if (parsed !== undefined && (!Number.isFinite(parsed) || parsed < 1)) return { message: '列宽必须大于或等于 1。', retry: false };
                        return apply(column.key, 'width', expected, draft => setBasicColumnLayout(draft, column.key, { width: parsed }), (state, next) => {
                            const savedLayout = record(record(state.component.option.columnLayout)[column.key]);
                            if (parsed === undefined) return Object.hasOwn(savedLayout, 'width') && savedLayout.width === null;
                            const width = basicColumnLayout(column.key, next, state.component.option.columnLayout).width;
                            return (typeof width === 'number' || typeof width === 'string' && /^\d+(?:\.\d+)?$/.test(width)) && Number(width) === parsed;
                        });
                    }} /></FieldRow>
                {numeric === null && layout.width != null && layout.width !== '' && <p className="muted">当前列宽：{String(layout.width)}</p>}
                {column.type !== 'selection' && <FieldRow label="运行时调整列宽"><Select label={'运行时调整列宽 ' + column.key} value={resize} disabled={ghost} options={[
                    { value: 'source', label: '跟随来源（' + (column.resizable ? '启用' : '停用') + '）' },
                    { value: 'on', label: '启用' }, { value: 'off', label: '停用' }
                ]} onValueChange={value => set({ resizable: value === 'source' ? undefined : value === 'on' }, 'resizable')} /></FieldRow>}
                <Button size="sm" variant="ghost" disabled={ghost || !Object.hasOwn(record(component.option.columnLayout), column.key)} aria-label={'恢复默认列布局 ' + column.key} onClick={() => set(null, 'layout')}>恢复默认</Button>
                </details></div>;
        })}
        {presentation && <PresentationDialog field={presentation.field} value={presentation.value} current={record(component.option.columnPresentation)[presentation.field]} disabled={disabled} close={() => { markPending(presentation.field, 'presentation-dialog', false); setPresentation(null); }} save={(patch, reviewed) => apply(presentation.field, 'presentation', reviewed ? current(presentation.field, 'presentation') : presentation.expected, draft => patchBasicColumnPresentation(draft, presentation.field, patch))} />}
        {expansion && <RowExpansionDialog value={expansion.value} fields={expansionFields} disabled={disabled} close={() => { pending?.('row-expansion', false); setExpansion(null); }} save={(mode, fields, reviewed) => {
            const state = live(), repeated = state ? duplicateBasicColumnKeys(state.view.available ? state.preview.component.option.dataset : state.component.option.dataset) : new Set<string>();
            if (!state) return { message: '表格已变化，请核对当前页面；草稿仍保留。', retry: true };
            const active = [...state.view.columns.values()].filter(column => column.type === 'expand' && (state.view.available ? column.current : column.local));
            if (active.length > 1 || active.some(column => repeated.has(column.key))) return { message: '展开列已变化，请核对当前表格；草稿仍保留。', retry: true };
            if (mode === 'fields' && (!state.view.available || fields.some(key => { const column = state.view.columns.get(key); return !column?.current || ['selection', 'expand'].includes(String(column.type)) || repeated.has(key); }))) return { message: '字段或数据来源已变化，请核对当前字段；草稿仍保留。', retry: true };
            const actual = rowExpansionEditSnapshot(state.component, state.global, state.view);
            if (!sameEditSnapshot(reviewed ? actual : expansion.expected, actual)) return { message: '列配置或数据来源已变化，请核对当前值。', retry: true };
            return edit(draft => patchBasicRowExpansion(draft, mode, fields)) === false ? { message: '当前页面未接受修改，请检查页面状态后重试。', retry: true } : null;
        }} />}
        {rowRule && <RowRuleDialog kind={rowRule.kind} value={rowRule.value} fields={expansionFields} disabled={disabled} close={() => { pending?.('row-rule-' + rowRule.kind, false); setRowRule(null); }} save={(rule, reviewed) => {
            const state = live(), dataset = state?.view.available ? state.preview.component.option.dataset : state?.component.option.dataset;
            if (!state || state.preview.remote && !state.view.available) return { message: '当前数据尚未就绪，请刷新后重试；草稿仍保留。', retry: true };
            if (!isBasicRowControlContainer(state.component.option.rowControl)) return { message: '行条件包含未知配置，请先核对原始数据；草稿仍保留。', retry: false };
            const repeated = duplicateBasicColumnKeys(dataset), active = [...state.view.columns.values()].filter(column => column.type === rowRule.kind && (state.view.available ? column.current : column.local));
            if (active.length > 1 || active.some(column => repeated.has(column.key)) || !active.length && (rowRule.kind === 'selection' || !basicRowExpansion(state.component.option.rowExpansion))) return { message: '选择列或展开列已变化，请核对当前表格；草稿仍保留。', retry: true };
            if (basicDisplayRuleFields(rule).some(field => { const column = state.view.columns.get(field); return !state.view.available || !column?.current || ['selection', 'expand'].includes(String(column.type)) || repeated.has(field); })) return { message: '字段或数据来源已变化，请核对当前字段；草稿仍保留。', retry: true };
            const actual = rowControlEditSnapshot(state.component, state.global, state.view);
            if (!sameEditSnapshot(reviewed ? actual : rowRule.expected, actual)) return { message: '表格配置或数据来源已变化，请核对当前值。', retry: true };
            return edit(draft => setBasicRowRule(draft, rowRule.kind, rule)) === false ? { message: '当前页面未接受修改，请检查页面状态后重试。', retry: true } : null;
        }} />}
    </details></>;
}
