import { useEffect, useId, useState } from 'react';
import { Button, Checkbox, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { eventTargetSummary, initialTargetExpansion, targetRows, targetSelectable, toggleEventTarget } from './targetTree.js';
import { useEventModel } from './modelState.js';

export function EventTargets({ component, runtime, value, onChange, onPick, single = false }: { component: W3DComponent; runtime: W3DRuntime | null; value: unknown; onChange(value: Config): void; onPick?(): void; single?: boolean }) {
    const controlId = useId();
    const model = useEventModel(component, runtime);
    const [query, setQuery] = useState(''), [expanded, setExpanded] = useState<Set<string> | null>(null), [limit, setLimit] = useState(300);
    useEffect(() => { setExpanded(null); setLimit(300); }, [model.instance, model.data.nodes, model.data.count, component.id]);
    const expandedKeys = expanded ?? initialTargetExpansion(model.data.nodes, model.data.count);
    const filter = asRecord(value), allRows = targetRows(model.data.nodes, null, ''), rows = targetRows(model.data.nodes, expandedKeys, query);
    const meshes = (Array.isArray(filter.meshNames) ? filter.meshNames : []).map(String), paths = (Array.isArray(filter.nodePaths) ? filter.nodePaths : []).map(String);
    const patch = (update: Config) => onChange({ ...filter, ...update });
    const toggle = (key: string) => { const next = new Set(expandedKeys); if (next.has(key)) next.delete(key); else next.add(key); setExpanded(next); };
    return <section className="w3dr-event-fields" aria-label="事件命中目标">
        <p className="w3dr-event-target-summary">{eventTargetSummary(filter, allRows)}</p>
        {!single && <FieldRow label="命中范围"><Select label="命中范围" value={String(filter.mode || 'target')} options={[{ value: 'target', label: '指定目标' }, { value: 'all', label: `全部 Mesh（${model.data.count}）` }]} onValueChange={mode => patch({ mode, ...(mode === 'all' ? { meshNames: [], nodePaths: [] } : {}) })} /></FieldRow>}
        {filter.mode !== 'all' && <>
            <Input aria-label="搜索事件目标" placeholder="搜索名称、路径或类型" value={query} onChange={event => { setQuery(event.target.value); setLimit(300); }} />
            <div className="w3dr-device-actions"><Button size="sm" onClick={() => setExpanded(new Set(allRows.map(row => row.key)))}>展开目标树</Button><Button size="sm" onClick={() => setExpanded(new Set())}>收起目标树</Button>{onPick && <Button size="sm" disabled={!model.instance} onClick={onPick}>从画布拾取</Button>}</div>
            {model.data.loading ? <p role="status">模型加载中</p> : <ul className="w3dr-event-target-tree" role={single ? 'radiogroup' : undefined} aria-label="事件目标树" onKeyDown={event => {
                if (!single || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:not(:disabled)')];
                const index = buttons.indexOf(event.target as HTMLButtonElement);
                if (index < 0) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1) + buttons.length) % buttons.length;
                buttons[next].focus(); buttons[next].click();
            }}>
                {rows.slice(0, limit).map(row => <li key={row.key} style={{ paddingLeft: 4 + row.depth * 12 }}>
                    <Button size="sm" variant="ghost" aria-label={`${expandedKeys.has(row.key) ? '收起' : '展开'}目标 ${row.node.name}`} disabled={!row.node.children.length} onClick={() => toggle(row.key)}>{row.node.children.length ? expandedKeys.has(row.key) ? '−' : '+' : '·'}</Button>
                    {single ? <Button id={`${controlId}-${row.key}`} role="radio" aria-label={`选择目标 ${row.node.name}`} aria-checked={row.node.isMesh ? meshes.includes(row.node.name) : paths.includes(row.node.nodePath || '')} size="sm" variant="ghost" disabled={!targetSelectable(row.node)} onClick={() => patch({ meshNames: row.node.isMesh ? [row.node.name] : [], nodePaths: row.node.isMesh ? [] : [row.node.nodePath], includeChildren: row.node.isMesh ? true : filter.includeChildren !== false })}>{(row.node.isMesh ? meshes.includes(row.node.name) : paths.includes(row.node.nodePath || '')) ? '●' : '○'}</Button>
                        : <Checkbox id={`${controlId}-${row.key}`} aria-label={`选择目标 ${row.node.name}`} disabled={!targetSelectable(row.node)} checked={row.node.isMesh ? meshes.includes(row.node.name) : paths.includes(row.node.nodePath || '')} onCheckedChange={() => onChange(toggleEventTarget(filter, row.node))} />}
                    <label htmlFor={`${controlId}-${row.key}`} title={row.node.nodePath}>{row.node.name}</label><small>{row.node.type}</small>
                </li>)}
            </ul>}
            {rows.length > limit && <Button size="sm" onClick={() => setLimit(count => count + 300)}>显示更多目标</Button>}
            {!model.data.loading && !rows.length && <p role="status">没有匹配的模型目标</p>}
            <label><Checkbox aria-label="包含子节点" checked={filter.includeChildren !== false} onCheckedChange={checked => patch({ includeChildren: checked === true })} /> 包含子节点</label>
            <div className="w3dr-device-actions">{[...meshes.map(name => ({ key: 'meshNames', name })), ...paths.map(name => ({ key: 'nodePaths', name }))].map(item => <Button key={item.key + item.name} size="sm" aria-label={`移除目标 ${item.name}`} onClick={() => patch({ [item.key]: (item.key === 'meshNames' ? meshes : paths).filter(name => name !== item.name) })}>{item.name} ×</Button>)}</div>
            <Button size="sm" disabled={!meshes.length && !paths.length} onClick={() => patch({ meshNames: [], nodePaths: [] })}>清空目标</Button>
            {!single && <details><summary>手工编辑目标名称与路径</summary>{(['meshNames', 'nodePaths'] as const).map(key => <FieldRow key={key} label={key === 'meshNames' ? 'Mesh 名称，每行一项' : '节点路径，每行一项'}><Textarea aria-label={key === 'meshNames' ? 'Mesh 名称' : '节点路径'} value={(key === 'meshNames' ? meshes : paths).join('\n')} onChange={event => patch({ [key]: event.target.value.split('\n').map(value => value.trim()).filter(Boolean) })} /></FieldRow>)}</details>}
        </>}
    </section>;
}
