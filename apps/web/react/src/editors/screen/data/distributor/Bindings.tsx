import { walkComponents, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { bindingsOf, columnLetter, resolveSourceColumn, supportedTarget, targetClaims, type DataBinding, type ModelColumnAlias } from './model';

export function DistributorBindings({ option, document, sourceId, columns, aliases, canonical, active, select, change }: { option: DataRecord; document: ScreenDocument; sourceId: string; columns: string[]; aliases: ModelColumnAlias[]; canonical: boolean; active: string; select: (id: string) => void; change: (patch: DataRecord) => void }) {
    const bindings = bindingsOf(option), claims = targetClaims(document, sourceId), targets = [...walkComponents(document.componentList)].filter(supportedTarget);
    const edit = (id: string, patch: Partial<DataBinding>) => change({ dataBindings: bindings.map(item => item.id === id ? { ...item, ...patch } : item) });
    return <section className="screen-request-section"><div className="distributor-actions"><h3>组件绑定</h3><Button size="sm" onClick={() => { const id = crypto.randomUUID(); change({ dataBindings: [...bindings, { id, targetComponentId: '', targetComponentIds: [], targetProperty: 'option.dataset', sourceRow: 0, sourceCol: '', cellRef: '', enabled: true }] }); select(id); }}>添加绑定</Button><Button size="sm" disabled={!bindings.length} onClick={() => { change({ dataBindings: [] }); select(''); }}>清空绑定</Button></div>
        <p className="muted">选择一条绑定，再点击左侧单元格填入引用。A0 表示第一列第一行；空值保持 null。</p>
        {bindings.map((binding, index) => {
            const occupied = new Set(bindings.filter(item => item.id !== binding.id && item.enabled === true).map(item => item.targetComponentId));
            const options = targets.filter(item => item.id === binding.targetComponentId || !claims.has(item.id) && !occupied.has(item.id)).map(item => ({ value: item.id, label: String(item.chartConfig?.title || item.key || item.id) + ' · ' + item.id }));
            if (binding.targetComponentId && !options.some(item => item.value === binding.targetComponentId)) options.push({ value: binding.targetComponentId, label: '目标已不存在 · ' + binding.targetComponentId });
            const strategy = typeof binding.sourceRow === 'number' ? 'index' : binding.sourceRow;
            const resolved = resolveSourceColumn(binding.sourceCol, columns, aliases, canonical, binding.sourceColOrigin), column = columns.indexOf(resolved.column), reference = binding.cellRef?.trim().toUpperCase();
            const mismatch = !resolved.ambiguous && binding.enabled === true && Boolean(binding.sourceCol) && columns.length > 0 && (column < 0 || Boolean(reference && typeof binding.sourceRow === 'number' && reference !== columnLetter(column) + binding.sourceRow));
            return <section className="distributor-binding" data-active={active === binding.id} key={binding.id} aria-label={'绑定 ' + (index + 1)}>
                <div className="distributor-actions"><Button size="sm" aria-pressed={active === binding.id} onClick={() => select(binding.id)}>{active === binding.id ? '正在选取单元格' : '选取单元格'} {index + 1}</Button><Switch aria-label={'启用绑定 ' + (index + 1)} checked={binding.enabled === true} onCheckedChange={enabled => edit(binding.id, { enabled })} /><Button size="sm" onClick={() => { change({ dataBindings: bindings.filter(item => item.id !== binding.id) }); if (active === binding.id) select(''); }}>移除绑定 {index + 1}</Button></div>
                <FieldRow label="目标组件"><Select label={'目标组件 ' + (index + 1)} value={binding.targetComponentId || ''} placeholder={options.length ? '选择文字、图片或数字' : '没有可绑定的目标组件'} disabled={!options.length} options={options} onValueChange={targetComponentId => edit(binding.id, { targetComponentId })} /></FieldRow>
                <FieldRow label="单元格引用"><div onFocus={() => select(binding.id)}><CommitTextField label={'单元格引用 ' + (index + 1)} value={binding.cellRef || ''} placeholder="A0" onValueCommit={cellRef => edit(binding.id, { cellRef })} /></div></FieldRow>
                <FieldRow label="取值行"><Select label={'取值行 ' + (index + 1)} value={strategy} options={[{ value: 'index', label: '指定行' }, { value: 'first', label: '首行' }, { value: 'last', label: '末行' }]} onValueChange={value => edit(binding.id, { sourceRow: value === 'index' ? 0 : value as 'first' | 'last', cellRef: '' })} /></FieldRow>
                {strategy === 'index' && <FieldRow label="行号"><NumericField aria-label={'来源行号 ' + (index + 1)} min={0} step={1} value={Number(binding.sourceRow)} onValueCommit={sourceRow => { if (sourceRow !== null) edit(binding.id, { sourceRow, cellRef: '' }); }} /></FieldRow>}
                <FieldRow label="来源列"><Select label={'来源列 ' + (index + 1)} value={binding.sourceCol || ''} placeholder="选择来源列" options={[...new Set([...columns, ...binding.sourceCol ? [binding.sourceCol] : []])].map(value => ({ value, label: value }))} onValueChange={sourceCol => edit(binding.id, { sourceCol, sourceColOrigin: canonical ? 'model-field' : 'column', cellRef: '' })} /></FieldRow>
                {resolved.ambiguous && <p className="form-error" role="status">来源列与模型字段别名冲突，请重新选择来源列或预览单元格。</p>}
                {resolved.ambiguous && canonical && columns.includes(binding.sourceCol) && <Button size="sm" onClick={() => edit(binding.id, { sourceColOrigin: 'model-field' })}>使用模型字段“{binding.sourceCol}”</Button>}
                {resolved.column && resolved.column !== binding.sourceCol && <p className="muted" role="status">已保存的来源列“{binding.sourceCol}”对应当前模型字段“{resolved.column}”。</p>}
                {mismatch && <p className="muted" role="status">当前预览与原单元格引用不一致，仍保留来源列“{binding.sourceCol}”；可重新选择单元格或来源列。</p>}
                {(claims.has(binding.targetComponentId) || occupied.has(binding.targetComponentId)) && <p className="form-error">目标组件存在其它有效绑定，请重新选择。</p>}
            </section>;
        })}
        {!bindings.length && <p className="muted">尚未添加绑定。</p>}
    </section>;
}
