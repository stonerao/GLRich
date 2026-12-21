import { useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Select, Spinner } from '@w3d/ui';
import { fetchModelTableFields, type ModelRelation } from '../../../../api/models';
import { useResource } from '../../useResource';
import type { ModelDraft } from '../draft';
import type { GraphPoint, TableSchema } from './Canvas';

export interface PendingTableRelation { source: string; target: string; identity: string; point: GraphPoint }

export function RelationDialog({ model, identity, pending, nodes, tables, tablesLoading, schema, schemaLoading, reloadSchema, disabled, cancel, confirm }: {
    model: ModelDraft; identity: string; pending: PendingTableRelation; nodes: string[]; tables: string[]; tablesLoading: boolean;
    schema: Record<string, TableSchema>; schemaLoading: boolean; reloadSchema: () => void; disabled?: boolean; cancel: () => void;
    confirm: (relation: ModelRelation, point: GraphPoint) => void;
}) {
    const [source, setSource] = useState(pending.source), [sourceField, setSourceField] = useState(''), [targetField, setTargetField] = useState(''), [joinType, setJoinType] = useState('LEFT');
    const sameSource = identity === pending.identity;
    const target = useResource(JSON.stringify([identity, pending.target]), signal => fetchModelTableFields(model, pending.target, signal), sameSource && Boolean(model.datasourceId));
    const origin = schema[source], unavailable = !sameSource || !nodes.includes(source) || nodes.includes(pending.target) || !tablesLoading && !tables.includes(pending.target);
    const ready = !disabled && !unavailable && !tablesLoading && !schemaLoading && !target.loading && !origin?.error && !target.error
        && Boolean(origin?.fields.some(field => field.fieldName === sourceField) && target.data?.some(field => field.fieldName === targetField));
    const options = (fields: typeof target.data) => (fields || []).map(field => ({ value: field.fieldName, label: field.fieldName + (field.dataType ? ' · ' + field.dataType : '') }));
    return <Dialog open onOpenChange={open => { if (!open) cancel(); }}><DialogContent title="建立表关联" description={'选择来源表与「' + pending.target + '」的关联字段。'}>
        {unavailable && <p role="alert" className="form-error">来源或表列表已变化，请关闭后重新添加。</p>}
        {origin?.error && <div role="alert" className="form-error">来源表字段读取失败：{origin.error} <Button size="sm" onClick={reloadSchema}>重试来源字段</Button></div>}
        {target.error && <div role="alert" className="form-error">目标表字段读取失败：{target.error} <Button size="sm" onClick={target.reload}>重试目标字段</Button></div>}
        {(schemaLoading || target.loading || tablesLoading) && <Spinner label="读取关联字段" />}
        <div className="model-relation-dialog-fields"><FieldRow label="来源表"><Select label="关联来源表" value={source} disabled={disabled || !sameSource} options={nodes.map(value => ({ value, label: value }))} onValueChange={value => { setSource(value); setSourceField(''); }} /></FieldRow>
            <FieldRow label="来源字段"><Select label="关联来源字段" value={sourceField} placeholder="选择字段" disabled={disabled || !sameSource || schemaLoading} options={options(origin?.fields || null)} onValueChange={setSourceField} /></FieldRow>
            <FieldRow label="关联类型"><Select label="表关联类型" value={joinType} disabled={disabled} options={['LEFT', 'RIGHT', 'INNER', 'FULL'].map(value => ({ value, label: value + ' JOIN' }))} onValueChange={setJoinType} /></FieldRow>
            <FieldRow label="目标字段"><Select label="关联目标字段" value={targetField} placeholder="选择字段" disabled={disabled || !sameSource || target.loading} options={options(target.data)} onValueChange={setTargetField} /></FieldRow></div>
        <div className="dialog-actions"><Button onClick={cancel}>取消</Button><Button variant="primary" disabled={!ready} onClick={() => confirm({ factTable: source, dimensionTable: pending.target, factTableField: sourceField, dimensionTableField: targetField, joinType }, pending.point)}>建立关联</Button></div>
    </DialogContent></Dialog>;
}
