import { useState, type DragEvent } from 'react';
import { Button, Input, Spinner } from '@w3d/ui';

export function TablePalette({ tables, used, disabled, loading, onSelect, onDragStart, onDragEnd }: {
    tables: { value: string; label: string }[]; used: string[]; disabled?: boolean; loading: boolean;
    onSelect: (table: string) => void; onDragStart: (table: string, event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void;
}) {
    const [filter, setFilter] = useState('');
    const query = filter.trim().toLocaleLowerCase();
    const shown = tables.filter(({ value, label }) => value.toLocaleLowerCase().includes(query) || label.toLocaleLowerCase().includes(query));
    return <aside className="model-graph-palette" aria-label="模型来源数据表"><h3>来源数据表</h3>
        <Input aria-label="搜索模型来源表" value={filter} onChange={event => setFilter(event.target.value)} disabled={disabled} placeholder="搜索表名" />
        {loading ? <Spinner label="读取来源数据表" /> : shown.length ? <ul>{shown.map(({ value: table, label }) => {
            const added = used.includes(table);
            return <li key={table}><Button size="sm" variant="ghost" className="model-graph-palette-item" aria-label={'添加表 ' + label} title={table} disabled={disabled || added} draggable={!disabled && !added}
                onClick={() => onSelect(table)} onDragStart={event => onDragStart(table, event)} onDragEnd={onDragEnd}><span>{label}</span>{added && <small>已添加</small>}</Button></li>;
        })}</ul> : <p className="muted">{filter ? '没有匹配的数据表。' : '暂无可用数据表。'}</p>}
    </aside>;
}
