import { useRef } from 'react';
import { Button, Checkbox, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { tableCellNode } from './cell-render';
import type { useBasicRowControls } from './row-controls';

type Controls = ReturnType<typeof useBasicRowControls>;

export function BasicSelectionHeader({ column, controls, page, original, interactive }: { column: DataRecord; controls: Controls; page: DataRecord[]; original: (row: DataRecord) => DataRecord; interactive: boolean }) {
    if (column.multiple === false) return null;
    const options = Array.isArray(column.options) ? column.options : [];
    return <span className="screen-table-basic-selection-heading"><Checkbox data-runtime-control aria-label="选择当前页" checked={controls.allChecked ? true : controls.someChecked ? 'indeterminate' : false} disabled={!interactive || !page.length} onCheckedChange={value => controls.togglePage(value === true)} />
        {options.length > 0 && <Menu><MenuTrigger asChild><Button data-runtime-control size="sm" variant="ghost" aria-label="选择选项" disabled={!interactive}><ChevronDown size={14} aria-hidden="true" /></Button></MenuTrigger><MenuContent>
            {options.map((option, index) => {
                const item = record(option), all = option === 'all', none = option === 'none';
                return <MenuItem key={index} disabled={Boolean(item.disabled)} onSelect={() => { if (all || none) controls.toggleAll(all); else if (typeof item.onSelect === 'function') item.onSelect(page.map(original)); }}>{all ? '选择全部' : none ? '取消全部' : tableCellNode(item.label)}</MenuItem>;
            })}
        </MenuContent></Menu>}
    </span>;
}

export function BasicSpecialCell({ column, row, controls, interactive, radioName, rowIndex, canExpand }: { column: DataRecord; row: DataRecord; controls: Controls; interactive: boolean; radioName: string; rowIndex: number; canExpand: (row: DataRecord, column: DataRecord) => boolean }) {
    const shift = useRef(false), selected = controls.checked.has(controls.key(row));
    if (column.type === 'expand') {
        if (!canExpand(row, column)) return null;
        const expanded = controls.expanded.has(controls.key(row));
        return <Button data-runtime-control size="sm" variant="ghost" className="screen-table-basic-expand" aria-label={expanded ? '收起第 ' + (rowIndex + 1) + ' 行' : '展开第 ' + (rowIndex + 1) + ' 行'} aria-expanded={expanded} disabled={!interactive} onClick={() => controls.toggleExpanded(row)}><ChevronRight size={16} aria-hidden="true" /></Button>;
    }
    const disabled = !interactive || controls.disabled(row), label = '选择第 ' + (rowIndex + 1) + ' 行';
    if (column.multiple === false) return <input data-runtime-control className="screen-table-basic-radio" type="radio" name={radioName} aria-label={label} checked={selected} disabled={disabled} onChange={() => controls.toggleRow(row, true, false, true)} />;
    return <Checkbox data-runtime-control aria-label={label} checked={controls.indeterminate.has(controls.key(row)) ? 'indeterminate' : selected} disabled={disabled} onClick={event => { shift.current = event.shiftKey; }} onKeyDown={event => { shift.current = event.shiftKey; }} onCheckedChange={value => controls.toggleRow(row, value === true, shift.current, false)} />;
}
