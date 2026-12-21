import { Button, FieldRow, NumericField, Select, ValueField } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { CommitInput, type EditOption } from '../../charts/Fields';

type ColumnListKey = 'header' | 'align' | 'columnWidth';
const lists: { key: ColumnListKey; label: string; itemLabel: string }[] = [
    { key: 'header', label: '表头数据', itemLabel: '表头' },
    { key: 'align', label: '列对齐方式', itemLabel: '对齐' },
    { key: 'columnWidth', label: '列宽度', itemLabel: '宽度' }
];
const aligns = [{ value: 'left', label: '左对齐' }, { value: 'center', label: '居中' }, { value: 'right', label: '右对齐' }];

export function LegacyColumnLists({ option, edit, disabled }: { option: DataRecord; edit: EditOption; disabled?: boolean }) {
    const change = (field: ColumnListKey, update: (items: unknown[]) => unknown[]) => edit(draft => {
        const source = Array.isArray(draft[field]) ? draft[field] : option[field];
        draft[field] = update(Array.isArray(source) ? [...source] : []);
    });
    return <div className="screen-table-fields">
        <p className="muted">对齐和宽度按显示列顺序设置；显示行号时，第一项对应序号列。</p>
        {lists.map(({ key, label, itemLabel }) => {
            const items = Array.isArray(option[key]) ? option[key] : [];
            return <details key={key}><summary>{label} · {items.length} 项</summary>
                {!items.length && <p className="muted">暂无配置，可添加单项。</p>}
                {items.map((item, index) => {
                    const name = itemLabel + ' ' + (index + 1), alignment = typeof item === 'string' && item ? item : 'left';
                    const options = aligns.some(entry => entry.value === alignment) ? aligns : [...aligns, { value: alignment, label: '自定义：' + alignment }];
                    const numeric = typeof item === 'number' ? item : typeof item === 'string' && item.trim() ? Number(item) : null;
                    const value = numeric !== null && Number.isFinite(numeric) ? numeric : null;
                    const set = (next: unknown) => change(key, current => current.map((entry, position) => position === index ? next : entry));
                    const move = (direction: -1 | 1) => change(key, current => { [current[index], current[index + direction]] = [current[index + direction], current[index]]; return current; });
                    return <div key={index}>
                        <FieldRow label={name}>{key === 'header' ? <ValueField definition={{ label: name, kind: 'text' }} value={item} disabled={disabled} onValueCommit={set} /> : key === 'align' ?
                            <Select label={name} value={alignment} options={options} disabled={disabled} onValueChange={set} /> :
                            <NumericField aria-label={name} value={value} nullable min={0} step="any" disabled={disabled} onValueCommit={set} />}</FieldRow>
                        {key === 'columnWidth' && value === null && item !== null && item !== undefined && item !== '' && <p className="muted">当前值：{String(item)}，可在批量输入中编辑。</p>}
                        <div className="chart-data-actions"><Button size="sm" variant="ghost" aria-label={'上移' + name} disabled={disabled || index === 0} onClick={() => move(-1)}>上移</Button>
                            <Button size="sm" variant="ghost" aria-label={'下移' + name} disabled={disabled || index === items.length - 1} onClick={() => move(1)}>下移</Button>
                            <Button size="sm" variant="ghost" aria-label={'删除' + name} disabled={disabled} onClick={() => change(key, current => current.filter((_, position) => position !== index))}>删除</Button></div>
                    </div>;
                })}
                <Button size="sm" variant="secondary" disabled={disabled} onClick={() => change(key, current => [...current, key === 'align' ? 'left' : key === 'columnWidth' ? null : ''])}>添加{itemLabel}</Button>
            </details>;
        })}
        <details><summary>批量输入（英文逗号分隔）</summary>{lists.map(({ key, label }) => <FieldRow key={key} label={label}>
            <CommitInput label={label} value={Array.isArray(option[key]) ? option[key].join(',') : ''} placeholder="按英文逗号分隔" disabled={disabled} onCommit={value => edit(draft => { draft[key] = value.split(','); })} />
        </FieldRow>)}</details>
    </div>;
}
