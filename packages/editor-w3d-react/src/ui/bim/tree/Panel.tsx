import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, EmptyState, FieldRow, Input, Select } from '@w3d/ui';
import { asRecord, readBimBinding, type BimBinding, type BimElement, type BimTarget, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { componentStreamKey } from '../../../runtime/governance/streaming/projection.js';
import { useAlarmState, useBimState } from '../state.js';
import { alarmStatusLabel } from '../status.js';
import { bimCorrectionDraft, bimElementsCsv, bimGroupKey, bimGroupLabels, downloadBimFile, emptyBimFilters, filterBimElements, groupBimElements, isBimVariableActive, type BimFilters, type BimGroupMode } from './data.js';

interface TreeModel { key: string; name: string; target: BimTarget; binding: BimBinding; available: boolean }
export function BimTree({ session, runtime }: { session: W3DSession; runtime: W3DRuntime | null }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), state = useBimState(runtime), manager = runtime?.getBim();
    const models: TreeModel[] = snapshot.document.components.filter(component => component.type === 'ModelLoader').map(component => {
        const key = componentStreamKey(component.id), live = state.models.find(item => item.key === key);
        return { key, name: component.name, target: { source: 'component', id: component.id }, binding: live && manager ? manager.getBinding(key)! : readBimBinding(component.config.bimBinding), available: Boolean(live) };
    });
    for (const model of state.models.filter(item => item.source === 'manifest')) models.push({ ...model, name: `${model.name} · 清单`, binding: manager!.getBinding(model.key)!, available: true });
    const selected = models.find(model => model.key === state.selection?.key) || models.find(model => model.target.source === 'component' && model.target.id === snapshot.selection) || models[0];
    const [localKey, setLocalKey] = useState(''), model = models.find(item => item.key === localKey && !item.available) || selected;
    const authorKey = state.models.find(item => item.source === 'component' && item.id === snapshot.selection)?.key;
    useEffect(() => { if (authorKey && manager) { setLocalKey(''); if (manager.getSnapshot().selection?.key !== authorKey) manager.select(authorKey, { meshName: '', nodePath: '' }); } }, [snapshot.selection, authorKey, manager]);
    return <section className="w3dr-bim-tree" aria-label="BIM 构件树">
        <div className="w3dr-panel-heading"><strong>BIM 构件</strong><Button size="sm" disabled={!model?.available} onClick={() => { if (!manager) return; if (state.querying) manager.stopQuery(); else manager.startQuery(); }}>{state.querying ? '结束点选' : '画布点选'}</Button></div>
        <div className="w3dr-bim-tree-model"><FieldRow label="当前 BIM 模型"><Select aria-label="当前 BIM 模型" label="当前 BIM 模型" value={model?.key || 'none'} options={models.length ? models.map(item => ({ value: item.key, label: item.name + (item.available ? '' : ' · 未加载') })) : [{ value: 'none', label: '无可用模型' }]} onValueChange={key => {
            const next = models.find(item => item.key === key); if (!next) return; setLocalKey(next.available ? '' : key);
            if (next.available) manager?.select(key, { meshName: '', nodePath: '' });
            if (next.target.source === 'component') session.select(next.target.id);
        }} /></FieldRow></div>
        {model ? <TreeContents key={model.key} model={model} session={session} runtime={runtime} /> : <EmptyState title="暂无 BIM 模型" description="先添加模型加载器，或加载已有的 BIM 模型。" />}
    </section>;
}

function TreeContents({ model, session, runtime }: { model: TreeModel; session: W3DSession; runtime: W3DRuntime | null }) {
    const state = useBimState(runtime), alarms = useAlarmState(runtime), [mode, setMode] = useState<BimGroupMode>('level-system'), [filters, setFilters] = useState<BimFilters>(emptyBimFilters), [checked, setChecked] = useState<string[]>([]), [expanded, setExpanded] = useState(new Set<string>()), [limits, setLimits] = useState<Record<string, number>>({}), [message, setMessage] = useState(''), [error, setError] = useState('');
    const [, refreshVariables] = useReducer(value => value + 1, 0);
    useEffect(() => runtime?.variables.subscribe(() => refreshVariables()), [runtime]);
    const { binding } = model, filtered = useMemo(() => filterBimElements(binding.elements, filters), [binding, filters]), groups = useMemo(() => groupBimElements(filtered, mode), [filtered, mode]), selection = state.selection?.key === model.key ? state.selection.element : null;
    const checkedElements = binding.elements.filter(element => checked.includes(element.elementId)), targets = checkedElements.length ? checkedElements : selection ? [selection] : [], ids = targets.map(element => element.elementId);
    const firstGroup = groups[0], firstKey = firstGroup ? bimGroupKey(mode, firstGroup.label) : '', firstChild = firstGroup?.groups[0] ? bimGroupKey(mode, firstGroup.label, firstGroup.groups[0].label) : '';
    useEffect(() => { if (firstKey) setExpanded(previous => new Set([...previous, firstKey, firstChild])); }, [firstKey, firstChild]);
    useEffect(() => {
        if (!selection) return;
        const [primary, secondary] = bimGroupLabels(selection, mode), key = bimGroupKey(mode, primary, secondary), group = groups.find(item => item.label === primary)?.groups.find(item => item.label === secondary), index = group?.elements.findIndex(element => element.elementId === selection.elementId) ?? -1;
        setExpanded(previous => new Set([...previous, bimGroupKey(mode, primary), key]));
        if (index >= 80) setLimits(previous => ({ ...previous, [key]: Math.max(previous[key] || 80, Math.ceil((index + 1) / 80) * 80) }));
    }, [selection?.elementId, selection?.category, selection?.level, selection?.system, selection?.name, mode, model.key]);
    const toggle = (key: string) => setExpanded(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const updateFilter = (key: keyof BimFilters, value: string) => { setFilters(previous => ({ ...previous, [key]: value })); setLimits({}); };
    const runtimeLabel = (element: BimElement) => runtime?.getBim().getElementMeta(model.key, element.elementId)?.label || (element.binding.alarmRuleIds.length ? '告警未就绪' : element.binding.variableName ? isBimVariableActive(runtime?.variables.getValue({ scope: 'project', name: element.binding.variableName })) ? '变量激活' : '变量待机' : '未联动');
    const run = (action: () => string) => { try { setMessage(action()); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : 'BIM 操作失败'); } };
    const action = (type: 'highlight' | 'isolate' | 'locate' | 'restore') => run(() => {
        const manager = runtime?.getBim(); if (!manager || !model.available) throw new Error('模型尚未加载');
        if (type === 'restore') { manager.restoreElements(model.key); return '已恢复本面板的高亮和隔离'; }
        if (type === 'highlight') return `已高亮 ${manager.highlightElements(model.key, ids)} 个 Mesh`;
        if (type === 'isolate') return `已隔离 ${manager.isolateElements(model.key, ids)} 个 Mesh`;
        const { center, size } = manager.elementBounds(model.key, ids), radius = Math.max(...size, 1);
        session.execute({ type: 'update_scene', config: { camera: { position: [center[0] + radius * 1.8, center[1] + radius * 1.2, center[2] + radius * 1.8], lookAt: center }, controls: { target: { x: center[0], y: center[1], z: center[2] } } } });
        return '已定位到构件区域，可撤销视角修改';
    });
    const exportCsv = (elements: BimElement[], prefix: string) => run(() => { downloadBimFile(bimElementsCsv(elements, runtimeLabel), 'text/csv;charset=utf-8;', prefix); return `已导出 ${elements.length} 条构件记录`; });
    const options = (values: string[], label: string) => [{ value: 'all', label }, ...[...new Set(values.filter(Boolean))].sort().map(value => ({ value: 'value:' + value, label: value }))];
    const selectFilter = (key: keyof BimFilters, label: string, values: string[]) => <FieldRow label={label}><Select label={label} aria-label={'BIM ' + label} value={filters[key] ? 'value:' + filters[key] : 'all'} options={options(values, '全部' + label)} onValueChange={value => updateFilter(key, value === 'all' ? '' : value.slice(6))} /></FieldRow>;
    const project = session.getSnapshot().document, alarmRules = Array.isArray(project.alarmRules) ? project.alarmRules : asRecord(project.alarmRules).rules, ruleLabels = new Map((Array.isArray(alarmRules) ? alarmRules : []).map(value => { const rule = asRecord(value); return [String(rule.id), String(rule.name || rule.id)]; }));
    const variableNames = [...binding.elements.map(element => element.binding.variableName), ...runtime?.variables.list('project').map(variable => variable.ref.name) || []], alarmIds = binding.elements.flatMap(element => element.binding.alarmRuleIds);
    return <div className="w3dr-bim-tree-body">
        <details className="w3dr-bim-tree-filters" open><summary>分组与筛选</summary><div className="w3dr-bim-tree-filter-fields">
            <FieldRow label="分组模式"><Select label="BIM 分组模式" aria-label="BIM 分组模式" value={mode} options={[{ value: 'level-system', label: '按楼层 / 系统' }, { value: 'category-level', label: '按类型 / 楼层' }]} onValueChange={value => { setMode(value as BimGroupMode); setExpanded(new Set()); setLimits({}); }} /></FieldRow>
            <Input aria-label="BIM 关键词筛选" placeholder="构件名 / ID / Mesh / 系统" value={filters.keyword} onChange={event => updateFilter('keyword', event.target.value)} />
            {selectFilter('level', '楼层', binding.elements.map(element => element.level))}{selectFilter('system', '系统', binding.elements.map(element => element.system))}{selectFilter('variable', '关联变量', variableNames)}
            <FieldRow label="关联告警"><Select label="关联告警" aria-label="BIM 关联告警" value={filters.alarm ? 'value:' + filters.alarm : 'all'} options={options(alarmIds, '全部告警').map(option => ({ ...option, label: ruleLabels.get(option.value.slice(6)) || option.label }))} onValueChange={value => updateFilter('alarm', value === 'all' ? '' : value.slice(6))} /></FieldRow>
            <FieldRow label="草稿状态"><Select label="草稿状态" aria-label="BIM 草稿状态" value={filters.draft || 'all'} options={[{ value: 'all', label: '全部构件' }, { value: 'draft-only', label: '仅草稿' }, { value: 'formal-only', label: '仅正式' }]} onValueChange={value => updateFilter('draft', value === 'all' ? '' : value)} /></FieldRow>
        </div></details>
        <div className="w3dr-bim-tree-summary"><span>筛选 {filtered.length} / {binding.elements.length}</span><span>草稿 {binding.elements.filter(element => element.properties.draft).length} / 正式 {binding.elements.filter(element => !element.properties.draft).length}</span><span>已勾选 {checkedElements.length} 个构件</span></div>
        <div className="w3dr-bim-tree-actions"><Button size="sm" onClick={() => setChecked(filtered.map(element => element.elementId))}>全选结果</Button><Button size="sm" onClick={() => setChecked([])}>清空选择</Button><Button size="sm" disabled={!model.available || !ids.length} onClick={() => action('highlight')}>高亮</Button><Button size="sm" disabled={!model.available || !ids.length} onClick={() => action('locate')}>定位</Button><Button size="sm" disabled={!model.available || !ids.length} onClick={() => action('isolate')}>隔离</Button><Button size="sm" disabled={!model.available} onClick={() => action('restore')}>恢复</Button><Button size="sm" disabled={!checkedElements.length} onClick={() => exportCsv(checkedElements, 'bim-checked-elements')}>导出勾选</Button><Button size="sm" disabled={!filtered.length} onClick={() => exportCsv(filtered, 'bim-elements')}>导出筛选</Button><Button size="sm" disabled={!checkedElements.length && !filtered.length} onClick={() => run(() => { const elements = checkedElements.length ? checkedElements : filtered; downloadBimFile(JSON.stringify(bimCorrectionDraft(binding, elements), null, 2), 'application/json;charset=utf-8;', 'bim-correction-draft'); return `已导出 ${elements.length} 条构件修正稿`; })}>导出修正</Button></div>
        {error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status" className="w3dr-property-message">{message}</p>}
        {alarmIds.length > 0 && <details><summary>关联告警运行状态</summary>{[...new Set(alarmIds)].map(id => { const rule = alarms.rules.find(rule => rule.id === id); return <p className="w3dr-property-message" key={id}>{rule?.name || ruleLabels.get(id) || id} · {alarmStatusLabel(rule?.status)}{rule?.error ? ' · ' + rule.error : ''}</p>; })}</details>}
        {groups.length ? <div className="w3dr-bim-tree-groups" aria-label="BIM 分组列表">{groups.map(primary => {
            const primaryKey = bimGroupKey(mode, primary.label);
            return <div key={primaryKey}><Button variant="ghost" className="w3dr-bim-group" aria-expanded={expanded.has(primaryKey)} onClick={() => toggle(primaryKey)}><span>{expanded.has(primaryKey) ? '▾' : '▸'} {primary.label}</span><small>{primary.groups.reduce((sum, group) => sum + group.elements.length, 0)}</small></Button>
                {expanded.has(primaryKey) && primary.groups.map(group => { const key = bimGroupKey(mode, primary.label, group.label), limit = limits[key] || 80; return <div key={key} className="w3dr-bim-subgroup"><Button variant="ghost" className="w3dr-bim-group" aria-expanded={expanded.has(key)} onClick={() => toggle(key)}><span>{expanded.has(key) ? '▾' : '▸'} {group.label}</span><small>{group.elements.length}</small></Button>
                    {expanded.has(key) && <div className="w3dr-bim-tree-elements">{group.elements.slice(0, limit).map(element => <div key={element.elementId} className="w3dr-bim-tree-element" data-selected={selection?.elementId === element.elementId || undefined}><Checkbox aria-label={'勾选构件 ' + element.elementId} checked={checkedElements.some(item => item.elementId === element.elementId)} onCheckedChange={value => setChecked(previous => value === true ? [...new Set([...previous, element.elementId])] : previous.filter(id => id !== element.elementId))} />
                        <Button variant="ghost" disabled={!model.available} aria-label={'选择构件 ' + element.elementId} aria-pressed={selection?.elementId === element.elementId} onClick={() => run(() => { runtime!.getBim().selectElement(model.key, element.elementId); runtime!.getBim().stopQuery(); if (model.target.source === 'component') session.select(model.target.id); return `已选择 ${element.name}`; })}><span><strong>{element.name}</strong><small>{element.elementId}</small></span><small className="w3dr-bim-state" style={{ color: runtime?.getBim().getElementMeta(model.key, element.elementId)?.color }} data-active={runtimeLabel(element) === '变量激活' || undefined}>{runtimeLabel(element)}</small></Button>
                    </div>)}{group.elements.length > limit && <Button size="sm" onClick={() => setLimits(previous => ({ ...previous, [key]: limit + 80 }))}>加载更多（剩余 {group.elements.length - limit}）</Button>}</div>}
                </div>; })}
            </div>;
        })}</div> : <EmptyState title={binding.elements.length ? '没有匹配的构件' : '尚未导入 BIM 映射'} description={binding.elements.length ? '调整筛选条件后重试。' : '在模型属性的 BIM 页导入构件映射。'} />}
    </div>;
}
