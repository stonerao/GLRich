import { useEffect, useRef, useState, type DragEvent } from 'react';
import { record } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Select, Spinner } from '@w3d/ui';
import { fetchModelTableFields, fetchModelTableOptions, type ModelField, type ModelRelation, type ModelSource, type TableField } from '../../../../api/models';
import { useResource } from '../../useResource';
import { DataDraftButton } from '../../ai-draft/Dialog';
import { modelDraftTables, modelGraphDraft } from '../../ai-draft/model';
import { fieldFromColumn, sourceKey, type ModelDraft } from '../draft';
import { SchemaFilter, useModelSchema } from '../SchemaFilter';
import { GraphCanvas, type GraphPoint, type TableSchema } from './Canvas';
import { RelationDialog, type PendingTableRelation } from './RelationDialog';
import { TablePalette } from './TablePalette';
import { fieldSourceName, planRelationRemoval, relationSource } from './relations';

export function GraphDefinition({ model, source, actor, change, onDraftChange, disabled, readOnly }: { model: ModelDraft; source?: ModelSource; actor?: { id: string } | null; change: (value: Partial<ModelDraft>) => void; onDraftChange: (pending: boolean) => void; disabled?: boolean; readOnly?: boolean }) {
    const [adding, setAdding] = useState(''), [pendingFact, setPendingFact] = useState<{ table: string; point?: GraphPoint; identity: string } | null>(null), [pendingRemoval, setPendingRemoval] = useState<string | null>(null);
    const [pendingRelation, setPendingRelation] = useState<PendingTableRelation | null>(null), [tableDragging, setTableDragging] = useState(false), [tableMessage, setTableMessage] = useState('');
    const schemaFilter = useModelSchema(model, source, actor, readOnly);
    const dragged = useRef<{ table: string; identity: string } | null>(null), identity = JSON.stringify([model.id || null, sourceKey(model), schemaFilter.schema]);
    useEffect(() => () => onDraftChange(false), [onDraftChange]);
    const tables = useResource(JSON.stringify([sourceKey(model), schemaFilter.schema]), signal => fetchModelTableOptions(model, signal, schemaFilter.schema || undefined),
        Boolean(model.datasourceId && (!readOnly || source?.sourceType === 'file')));
    const nodes = [...new Set([model.factTable, ...model.dimensionTables.map(relation => relation.dimensionTable)].filter((value): value is string => Boolean(value)))];
    const pg = ['POSTGRESQL', 'KINGBASE', 'OSCAR', 'XUGU'].includes((source?.datasourceType || model.datasourceType || '').toUpperCase());
    const canonical = (table: string) => pg && !table.includes('.') ? 'public.' + table : table;
    const hasNode = (table: string) => nodes.some(node => canonical(node) === canonical(table));
    const schema = useResource(sourceKey(model) + ':' + JSON.stringify(nodes), async signal => Object.fromEntries(await Promise.all(nodes.map(async table => {
        try { return [table, { fields: await fetchModelTableFields(model, table, signal), error: '' }]; }
        catch (reason) { return [table, { fields: [], error: reason instanceof Error ? reason.message : '字段读取失败' }]; }
    }))) as Record<string, TableSchema>, Boolean(model.datasourceId && nodes.length && !readOnly));
    const declared = Object.fromEntries(nodes.map(table => [table, { error: '', fields: model.fields.filter(field => (field.sourceTable || model.factTable) === table && !field.isCalculated && field.fieldType !== 'CALCULATED').map(field => ({ ...field, fieldName: fieldSourceName(field, model.factTable) })) }]));
    const relations = model.dimensionTables, tableOptions = [...(tables.data || [])], allTables = tableOptions.map(table => table.value);
    const labels = new Map(tableOptions.map(({ value, label }) => [value, label]));
    const removal = pendingRemoval ? planRelationRemoval(model, pendingRemoval) : null;
    if (model.factTable && !allTables.includes(model.factTable)) tableOptions.push({ value: model.factTable, label: model.factTable + ' · 当前引用' });
    const setRelations = (dimensionTables: ModelRelation[], fields = model.fields) => change({ dimensionTables, tableRelations: dimensionTables, fields });
    const editRelation = (index: number, patch: Partial<ModelRelation>) => setRelations(relations.map((relation, i) => i === index ? { ...relation, ...patch } : relation));
    const columnOptions = (table: string, current?: string) => {
        const options = (schema.data?.[table]?.fields || []).map(column => ({ value: column.fieldName, label: column.fieldName + ' · ' + column.dataType }));
        if (current && !options.some(item => item.value === current)) options.push({ value: current, label: current + ' · 当前引用' }); return options;
    };
    const toggle = (table: string, column: TableField, selected: boolean) => {
        const matches = (field: ModelField) => !field.isCalculated && field.fieldType !== 'CALCULATED' && (field.sourceTable || model.factTable) === table && fieldSourceName(field, model.factTable) === column.fieldName;
        if (selected && !model.fields.some(matches)) change({ fields: [...model.fields, fieldFromColumn(column, table, model.fields)] });
        else if (!selected) change({ fields: model.fields.filter(field => !matches(field)) });
    };
    const setFactTable = (factTable: string, point?: GraphPoint) => { setAdding(''); change({ factTable, fields: [], dimensionTables: [], tableRelations: [], modelConfig: { ...model.modelConfig, factTable, fields: [], tableRelations: [], dimensionTables: [], reactLayout: point ? { [factTable]: point } : {} } }); };
    const closeFact = () => { setPendingFact(null); onDraftChange(false); };
    const closeRelation = () => { setPendingRelation(null); onDraftChange(false); };
    const chooseFact = (table: string, point?: GraphPoint) => { if (model.factTable && canonical(table) === canonical(model.factTable)) return; if (model.fields.length || relations.length) { setPendingFact({ table, point, identity }); onDraftChange(true); } else setFactTable(table, point); };
    const nextPoint = (source: string): GraphPoint => { const index = nodes.indexOf(source), position = record(record(model.modelConfig.reactLayout)[source]); return { x: Number(position.x ?? 32 + index * 280) + 280, y: Number(position.y ?? 32) }; };
    const addTable = (table: string, target: string | null, point: GraphPoint) => {
        if (disabled || readOnly || tables.loading || !allTables.includes(table)) { setTableMessage('来源表已变化，请重新选择。'); return; }
        if (hasNode(table)) { setTableMessage('表 ' + table + ' 已在画布中。'); return; }
        setTableMessage('');
        if (!model.factTable) { chooseFact(table, point); return; }
        if (!target || !nodes.includes(target)) { setTableMessage('请将表拖到已有表节点上以建立关联。'); return; }
        setPendingRelation({ source: target, target: table, identity, point }); onDraftChange(true);
    };
    const startTableDrag = (table: string, event: DragEvent<HTMLButtonElement>) => {
        if (disabled || readOnly || tables.loading || !allTables.includes(table) || hasNode(table)) { event.preventDefault(); return; }
        dragged.current = { table, identity }; event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData('application/x-w3d-model-table', table); setTableDragging(true); setTableMessage('');
    };
    const endTableDrag = () => { dragged.current = null; setTableDragging(false); };
    const dropTable = (target: string | null, point: GraphPoint) => {
        const payload = dragged.current; endTableDrag();
        if (!payload || payload.identity !== identity) { setTableMessage('数据来源已变化，请重新拖动。'); return; }
        addTable(payload.table, target, point);
    };
    const confirmRelation = (relation: ModelRelation, point: GraphPoint) => {
        if (!pendingRelation || pendingRelation.identity !== identity || disabled || readOnly || tables.loading || !allTables.includes(relation.dimensionTable) || hasNode(relation.dimensionTable) || !relation.factTable || !nodes.includes(relation.factTable)) { setTableMessage('来源或表关联已变化，请重新添加。'); closeRelation(); return; }
        const dimensionTables = [...relations, relation];
        change({ dimensionTables, tableRelations: dimensionTables, modelConfig: { ...model.modelConfig, reactLayout: { ...record(model.modelConfig.reactLayout), [relation.dimensionTable]: point } } });
        closeRelation();
    };
    return <section className="model-editor-section model-graph-section" aria-label="图形模型">
        <SchemaFilter state={schemaFilter} disabled={disabled} />
        <div className="model-graph-source-fields"><FieldRow label="事实表"><Select label="模型事实表" disabled={disabled || tables.loading} value={model.factTable || ''} placeholder="选择事实表" options={tableOptions} onValueChange={factTable => chooseFact(factTable)} /></FieldRow>
            <div className="model-inline-fields" role="group" aria-label="添加关联表"><Select label="待添加关联表" disabled={disabled || !model.factTable || tables.loading} value={adding} placeholder="选择关联表" options={allTables.filter(table => !hasNode(table)).map(value => ({ value, label: value }))} onValueChange={setAdding} />
                <Button disabled={disabled || !adding || !allTables.includes(adding) || hasNode(adding)} onClick={() => { setRelations([...relations, { dimensionTable: adding, factTable: model.factTable, factTableField: '', dimensionTableField: '', joinType: 'LEFT' }]); setAdding(''); }}>添加关联</Button></div>
            <div className="model-inline-actions">
                {!readOnly && <DataDraftButton mode="graph" identity={JSON.stringify([identity, nodes, relations, model.fields])}
                    disabled={disabled || tables.loading || !allTables.length || Boolean(pendingFact || pendingRelation || pendingRemoval)}
                    context={async (signal, input) => ({ aggregate: model.modelType === 'AGGREGATION', tables: await modelDraftTables(model, allTables, nodes, input, signal) })}
                    prepare={(result, _signal, context) => {
                        if (result.kind !== 'graph') throw Error('AI 未返回图形模型草稿');
                        return modelGraphDraft(model, result, context?.tables);
                    }} apply={change} />}
                <Button size="sm" disabled={disabled || !nodes.length} onClick={() => change({ modelConfig: { ...model.modelConfig, reactLayout: Object.fromEntries(nodes.map((table, index) => [table, { x: 32 + index * 280, y: 32 }])) } })}>自动布局</Button>
                <Button size="sm" disabled={readOnly || schema.loading || !nodes.length} onClick={schema.reload}>刷新字段</Button>
            </div>
        </div>
        {tables.error && <p className="form-error" role="alert">{tables.error}</p>}{schema.error && <p className="form-error" role="alert">{schema.error}</p>}{tables.loading && <Spinner label="读取建模数据表" />}
        {tableMessage && <p className="muted" role="status">{tableMessage}</p>}
        <div className="model-graph-layout" data-readonly={readOnly || undefined}>{!readOnly && <TablePalette key={identity} tables={tables.data || []} used={allTables.filter(hasNode)} disabled={disabled} loading={tables.loading} onSelect={table => addTable(table, model.factTable || null, model.factTable ? nextPoint(model.factTable) : { x: 32, y: 32 })} onDragStart={startTableDrag} onDragEnd={endTableDrag} />}
            <GraphCanvas model={model} labels={labels} schema={readOnly ? declared : schema.data || {}} loading={schema.loading} disabled={disabled} change={change} toggle={toggle} remove={setPendingRemoval} tableDragActive={tableDragging} dropTable={dropTable} /></div>
        {relations.length > 0 && <div className="model-relation-list"><h3>表关联</h3>{relations.map((relation, index) => {
            const left = relationSource(relation, model.factTable), connected = [model.factTable, ...relations.slice(0, index).map(item => item.dimensionTable)].filter((value): value is string => Boolean(value));
            if (left && !connected.includes(left)) connected.push(left);
            return <div className="model-relation-row" key={relation.dimensionTable}><FieldRow label="来源表"><Select label={'关联来源表 ' + (index + 1)} disabled={disabled} value={left} options={connected.map(value => ({ value, label: value }))} onValueChange={factTable => editRelation(index, { factTable, factTableField: '' })} /></FieldRow>
                <FieldRow label="来源字段"><Select label={'关联来源字段 ' + (index + 1)} disabled={disabled} value={relation.factTableField || ''} placeholder="选择字段" options={columnOptions(left, relation.factTableField)} onValueChange={factTableField => editRelation(index, { factTableField })} /></FieldRow>
                <FieldRow label="关联类型"><Select label={'关联类型 ' + (index + 1)} disabled={disabled} value={relation.joinType || 'LEFT'} options={['LEFT', 'RIGHT', 'INNER', 'FULL'].map(value => ({ value, label: value + ' JOIN' }))} onValueChange={joinType => editRelation(index, { joinType })} /></FieldRow>
                <FieldRow label={relation.dimensionTable}><Select label={'目标关联字段 ' + (index + 1)} disabled={disabled} value={relation.dimensionTableField || ''} placeholder="选择字段" options={columnOptions(relation.dimensionTable, relation.dimensionTableField)} onValueChange={dimensionTableField => editRelation(index, { dimensionTableField })} /></FieldRow>
            </div>;
        })}</div>}
        {pendingFact && <Dialog open onOpenChange={open => { if (!open) closeFact(); }}><DialogContent title="更换事实表" description="更换后将清空当前模型字段和表关联。">
            <p>从「{model.factTable || '未选择'}」更换为「{pendingFact.table}」，将移除 {model.fields.length} 个字段和 {relations.length} 个关联。</p>{pendingFact.identity !== identity && <p className="form-error" role="alert">数据来源已变化，请重新选择。</p>}<div className="dialog-actions"><Button onClick={closeFact}>取消</Button><Button variant="danger" disabled={disabled || tables.loading || pendingFact.identity !== identity || !allTables.includes(pendingFact.table)} onClick={() => { setFactTable(pendingFact.table, pendingFact.point); closeFact(); }}>确认更换</Button></div>
        </DialogContent></Dialog>}
        {pendingRelation && <RelationDialog key={JSON.stringify([pendingRelation.identity, pendingRelation.source, pendingRelation.target])} model={model} identity={identity} pending={pendingRelation} nodes={nodes} tables={allTables} tablesLoading={tables.loading} schema={schema.data || {}} schemaLoading={schema.loading} reloadSchema={schema.reload} disabled={disabled} cancel={closeRelation} confirm={confirmRelation} />}
        {pendingRemoval && removal && <Dialog open onOpenChange={open => { if (!open) setPendingRemoval(null); }}><DialogContent title="移除关联表" description="依赖此表的后续关联也将一并移除。">
            <p>将移除 {removal.tables.length} 个关联：{removal.tables.join('、')}；同时移除 {removal.removedFields.length} 个来源字段。</p>{removal.calculatedFields.length > 0 && <p className="muted">计算字段会保留，请核对其中对已移除表或字段的引用。</p>}
            <div className="dialog-actions"><Button onClick={() => setPendingRemoval(null)}>取消</Button><Button variant="danger" disabled={disabled} onClick={() => { setRelations(removal.relations, removal.fields); setPendingRemoval(null); }}>确认移除</Button></div>
        </DialogContent></Dialog>}
    </section>;
}
