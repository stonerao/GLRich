import { useCallback, useMemo, useRef, useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { createTreeMate, type Key } from 'treemate';
import { basicTreeRows } from './tree-rows';
import { evaluateBasicRowRule, type BasicRowRule } from './row-rule';

export function useBasicRowControls(allRows: DataRecord[], rows: DataRecord[], page: DataRecord[], dimensions: DataRecord[], original: (row: DataRecord) => DataRecord, identity: (row: DataRecord) => DataRecord, rule: BasicRowRule | null) {
    const [checked, setChecked] = useState<Key[]>([]), [expanded, setExpanded] = useState<Set<Key>>(() => new Set());
    const lastSelected = useRef<Key | undefined>(undefined), generated = useRef(new WeakMap<DataRecord, string>()), sequence = useRef(0);
    const selection = dimensions.find(column => column.type === 'selection'), isDisabled = selection?.disabled;
    const explicit = useCallback((row: DataRecord): Key | undefined => {
        const value = identity(row).key;
        return typeof value === 'string' || typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    }, [identity]);
    const counts = useMemo(() => {
        const result = new Map<Key, number>();
        const visit = (row: DataRecord) => {
            const value = explicit(row);
            if (value !== undefined) result.set(value, (result.get(value) || 0) + 1);
            const children = original(row).children;
            if (Array.isArray(children)) children.forEach(visit);
        };
        allRows.forEach(visit);
        return result;
    }, [allRows, explicit, original]);
    const key = useCallback((row: DataRecord): Key => {
        const value = explicit(row);
        if (value !== undefined && counts.get(value) === 1) return 'explicit:' + typeof value + ':' + String(value);
        let valueKey = generated.current.get(row);
        if (valueKey === undefined) { valueKey = 'local:' + sequence.current++; generated.current.set(row, valueKey); }
        return valueKey;
    }, [counts, explicit]);
    const disabled = useCallback((row: DataRecord) => rule ? evaluateBasicRowRule(rule, original(row), row, legacyFieldValue) : typeof isDisabled === 'function' && Boolean(isDisabled(original(row))), [rule, isDisabled, original]);
    const tree = useMemo(() => createTreeMate<DataRecord>(rows, {
        ignoreEmptyChildren: true,
        getKey: key,
        getChildren: row => original(row).children,
        getDisabled: disabled
    }), [rows, original, disabled, key]);
    const multiple = selection?.multiple !== false, hasSelection = Boolean(selection);
    const state = useMemo(() => !hasSelection ? { checkedKeys: [], indeterminateKeys: [] } : multiple ? tree.getCheckedKeys(checked, { cascade: true, allowNotLoaded: false }) : { checkedKeys: checked.slice(0, 1), indeterminateKeys: [] }, [tree, checked, hasSelection, multiple]);
    const checkedKeys = new Set(state.checkedKeys), indeterminate = new Set(state.indeterminateKeys), selectable = page.filter(row => !disabled(row));
    const checkedCount = selectable.filter(row => checkedKeys.has(key(row))).length, allChecked = checkedCount > 0 && checkedCount === selectable.length;
    const someChecked = checkedCount > 0 && checkedCount < selectable.length || page.some(row => indeterminate.has(key(row)));
    const update = (items: DataRecord[], value: boolean, single = false) => {
        const keys = items.filter(row => !disabled(row) && tree.getNode(key(row))).map(key);
        if (!keys.length) return;
        setChecked(previous => {
            if (single) return [keys[0]];
            const current = tree.getCheckedKeys(previous, { cascade: true, allowNotLoaded: false }).checkedKeys;
            return (value ? tree.check(keys, current, { cascade: true, allowNotLoaded: false }) : tree.uncheck(keys, current, { cascade: true, allowNotLoaded: false })).checkedKeys;
        });
    };
    const toggleRow = (row: DataRecord, value: boolean, shift: boolean, single: boolean) => {
        const rowKey = key(row);
        if (rowKey == null || !tree.getNode(rowKey)) return;
        const visible = shift && !single ? basicTreeRows(page, tree, expanded) : [];
        const start = visible.findIndex(item => item.node.key === lastSelected.current), end = visible.findIndex(item => item.node.key === rowKey);
        update(start < 0 || end < 0 ? [row] : visible.slice(Math.min(start, end), Math.max(start, end) + 1).map(item => item.row), value, single);
        lastSelected.current = rowKey;
    };
    const toggleExpanded = (row: DataRecord) => setExpanded(previous => {
        const next = new Set(previous), rowKey = key(row);
        if (next.has(rowKey)) next.delete(rowKey); else next.add(rowKey);
        return next;
    });
    return { key, checked: checkedKeys, indeterminate, expanded, disabled, allChecked, someChecked, tree, toggleRow, toggleExpanded, togglePage: (value: boolean) => update(page, value), toggleAll: (value: boolean) => update(rows, value) };
}
