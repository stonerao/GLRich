import { useRef, useState } from 'react';
import { record } from '@w3d/screen-core';
import { Button, Checkbox, Spinner } from '@w3d/ui';
import type { TableField } from '../../../../api/models';
import type { ModelDraft } from '../draft';
import { fieldSourceName, relationSource } from './relations';

export interface TableSchema { fields: TableField[]; error: string }
export interface GraphPoint { x: number; y: number }
interface Drag { table: string; startX: number; startY: number; point: GraphPoint; pointer: number }
export function GraphCanvas({ model, labels, schema, loading, disabled, change, toggle, remove, tableDragActive, dropTable }: {
    model: ModelDraft; labels: ReadonlyMap<string, string>; schema: Record<string, TableSchema>; loading: boolean; disabled?: boolean; change: (value: Partial<ModelDraft>) => void;
    toggle: (table: string, column: TableField, selected: boolean) => void; remove: (table: string) => void;
    tableDragActive: boolean; dropTable: (target: string | null, point: GraphPoint) => void;
}) {
    const tables = [...new Set([model.factTable, ...model.dimensionTables.map(relation => relation.dimensionTable)].filter((value): value is string => Boolean(value)))];
    const layout = record(model.modelConfig.reactLayout), drag = useRef<Drag | null>(null), canvas = useRef<HTMLDivElement>(null), [moving, setMoving] = useState<{ table: string; point: GraphPoint } | null>(null);
    const point = (table: string, index: number): GraphPoint => moving?.table === table ? moving.point : { x: Number(record(layout[table]).x ?? 32 + index * 280), y: Number(record(layout[table]).y ?? 32) };
    const positions = Object.fromEntries(tables.map((table, index) => [table, point(table, index)]));
    const commit = (table: string, point: GraphPoint) => change({ modelConfig: { ...model.modelConfig, reactLayout: { ...layout, [table]: point } } });
    const size = tables.length > 1 ? 'multi' : tables.length ? 'single' : 'empty';
    const width = Math.max(0, ...Object.values(positions).map(point => point.x + 272));
    const minimumHeight = { empty: 176, single: 298, multi: 440 }[size];
    const nodeSpace = size === 'multi' ? 288 : 264;
    const height = Math.max(minimumHeight, ...Object.values(positions).map(point => point.y + nodeSpace));
    return <div className="model-graph-scroll" role="region" aria-label="图形模型画布" tabIndex={0} data-size={size} data-table-drag={tableDragActive || undefined}
        onDragOver={event => { if (tableDragActive && !disabled) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={event => { if (!tableDragActive || disabled || !canvas.current) return; event.preventDefault(); const rect = canvas.current.getBoundingClientRect(); dropTable(null, { x: Math.max(0, event.clientX - rect.left - 120), y: Math.max(0, event.clientY - rect.top - 32) }); }}>
        <div ref={canvas} className="model-graph-canvas" style={{ width, height }}>
            {!tables.length && <p className="muted">{disabled ? '暂无事实表。' : '选择事实表，或将来源表拖入画布。'}</p>}
            <svg className="model-graph-lines" width={width} height={height} aria-label="模型表关联线">{model.dimensionTables.map((relation, index) => {
                const start = positions[relationSource(relation, model.factTable)], end = positions[relation.dimensionTable]; if (!start || !end) return null;
                const x1 = start.x + 240, y1 = start.y + 32, x2 = end.x, y2 = end.y + 32;
                return <g key={index}><path d={`M${x1},${y1} C${x1 + 40},${y1} ${x2 - 40},${y2} ${x2},${y2}`} /><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 8}>{relation.joinType || 'LEFT'}</text></g>;
            })}</svg>
            {tables.map((table, index) => { const node = positions[table], current = schema[table], label = labels.get(table) || table;
                return <section key={table} className="model-graph-node" data-fact={index === 0 || undefined} aria-label={'表节点 ' + label} style={{ left: node.x, top: node.y }}
                    onDrop={event => { if (!tableDragActive || disabled) return; event.preventDefault(); event.stopPropagation(); dropTable(table, { x: node.x + 280, y: node.y }); }}>
                    <button className="model-graph-node-handle" type="button" disabled={disabled} aria-label={'移动表 ' + label} aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight" onPointerDown={event => {
                        if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
                        drag.current = { table, startX: event.clientX, startY: event.clientY, point: node, pointer: event.pointerId };
                    }} onPointerMove={event => { const owned = drag.current; if (owned?.pointer === event.pointerId) setMoving({ table, point: { x: Math.max(0, owned.point.x + event.clientX - owned.startX), y: Math.max(0, owned.point.y + event.clientY - owned.startY) } }); }}
                        onPointerUp={event => { const owned = drag.current; if (owned?.pointer !== event.pointerId) return; drag.current = null; setMoving(null); commit(table, { x: Math.max(0, owned.point.x + event.clientX - owned.startX), y: Math.max(0, owned.point.y + event.clientY - owned.startY) }); }}
                        onPointerCancel={() => { drag.current = null; setMoving(null); }} onKeyDown={event => { const step: Record<string, GraphPoint> = { ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 }, ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 } };
                            const delta = step[event.key]; if (delta) { event.preventDefault(); commit(table, { x: Math.max(0, node.x + delta.x), y: Math.max(0, node.y + delta.y) }); } }}>
                        <strong title={table}>{label}</strong><small>{index === 0 ? '事实表' : '关联表'}</small>
                    </button>
                    {loading && !current ? <Spinner label={'读取表 ' + table} /> : current?.error ? <p className="form-error" role="alert">{current.error}</p> : <ul className="model-graph-columns">{current?.fields.map(column => {
                        const selected = model.fields.some(field => !field.isCalculated && field.fieldType !== 'CALCULATED' && (field.sourceTable || model.factTable) === table && fieldSourceName(field, model.factTable) === column.fieldName);
                        const label = column.fieldComment || column.fieldAlias || column.fieldName;
                        return <li key={column.fieldName}><Checkbox disabled={disabled} aria-label={'选择字段 ' + table + '.' + column.fieldName} checked={selected} onCheckedChange={value => toggle(table, column, value === true)} />
                            <span title={column.fieldName}>{label}{label !== column.fieldName && <small>{column.fieldName}</small>}</span><small title={column.dataType}>{column.dataType}</small></li>;
                    })}</ul>}
                    {index > 0 && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => remove(table)}>移除关联表</Button>}
                </section>;
            })}
        </div>
        {tableDragActive && tables.length > 0 && <div className="model-graph-drop-hint" role="status">拖到已有表上添加关联</div>}
    </div>;
}
