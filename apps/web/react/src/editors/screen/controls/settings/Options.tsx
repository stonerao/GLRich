import { useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow } from '@w3d/ui';
import { findComponentById, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { CommitInput, type EditOption } from '../../charts/Fields';
import { ChoiceMenu } from '../ChoiceMenu';
import { controlChoices } from '../options';
import { changeControlOption, reconcileLocalSelect } from './model';
import { radioDataset } from '../radio-data';
import { selectDataset } from '../selectSource';
import { timelineDataset, timelineField } from '../timeline/model';
import { useSettingsAI } from '../../ai-settings/useSettingsAI';
import type { SettingField } from '../../ai-settings/model';

export function DefaultChoice({ option, field, label = '默认值', multiple, tab, edit }: { option: DataRecord; field: string; label?: string; multiple?: boolean; tab?: boolean; edit: EditOption }) {
    let items: ReturnType<typeof controlChoices> = [], error = '';
    try { items = controlChoices(field === 'defaultValue' ? radioDataset(option.dataset, false) : field === 'selectValue' ? selectDataset(option.dataset, Boolean(option.filterScope), false) : option.dataset); } catch (reason) { error = reason instanceof Error ? reason.message : '候选数据无效'; }
    if (tab) items = items.map(item => ({ ...item, value: item.label }));
    if (field === 'selectValue' && option.showAll) items = [{ value: '', label: String(option.allLabel || '全部') }, ...items];
    return <><FieldRow label={label}><ChoiceMenu label={label} value={option[field]} selected={option[field] !== null && option[field] !== undefined} multiple={multiple} items={items} showAll={!tab} allLabel="清空选择" choose={(value, selected) => edit(draft => { draft[field] = selected ? value : multiple ? [] : null; })} /></FieldRow>{error && <p role="alert">{error}</p>}</>;
}

export function ControlOptionsEditor({ input, option, radio, timeline = false, disabled, edit }: { input: ScreenInspectorProps; option: DataRecord; radio?: boolean; timeline?: boolean; disabled?: boolean; edit: EditOption }) {
    const [open, setOpen] = useState(false), dataset = radio ? radioDataset(option.dataset, false) : timeline ? timelineDataset(option.dataset) : selectDataset(option.dataset, Boolean(option.filterScope), false), rows = Array.isArray(dataset) ? dataset : [], noun = timeline ? '节点' : '选项';
    const [staged, setStaged] = useState<{ dataset: unknown; base: unknown } | null>(null), [error, setError] = useState('');
    const field = (current: DataRecord, key: 'label' | 'value') => timeline ? timelineField({ ...input.component, option: current }, key) : key;
    const rowValue = (value: unknown, key: 'label' | 'value') => value && typeof value === 'object' ? (value as Record<string, unknown>)[field(option, key)] : undefined;
    const update: EditOption = change => edit(draft => {
        if (findComponentById(input.session.getSnapshot().document, input.component.id)?.option.dataset !== input.component.option.dataset) throw Error('候选已变化，请重新打开选项编辑器');
        if (radio && !Array.isArray(draft.dataset)) draft.dataset = radioDataset(draft.dataset, false);
        if (timeline && !Array.isArray(draft.dataset)) draft.dataset = timelineDataset(draft.dataset);
        if (!radio && !timeline && !Array.isArray(draft.dataset)) draft.dataset = selectDataset(draft.dataset, Boolean(draft.filterScope), false);
        change(draft);
        if (!radio && !timeline) reconcileLocalSelect(draft);
    });
    const changeRow = (index: number, key: 'label' | 'value', value: string) => update(draft => {
        if (!timeline) { changeControlOption(draft, index, key, value); return; }
        const row = Array.isArray(draft.dataset) ? draft.dataset[index] : undefined;
        if (!row || typeof row !== 'object') throw Error('节点已变化，请重新打开节点编辑器');
        (row as Record<string, unknown>)[field(draft, key)] = value;
    });
    const ai = useSettingsAI({ ...input, disabled, active: open, area: noun + '数据', draft: { ...option, dataset: staged?.dataset ?? rows },
        revisionContext: JSON.stringify(rows),
        blockedReason: staged && JSON.stringify(staged.base) !== JSON.stringify(rows) ? '选项已经变化，请关闭后重新生成建议。' : undefined,
        update: draft => { setStaged(current => ({ dataset: draft.dataset, base: current?.base ?? rows })); setError(''); },
        fields: draft => (Array.isArray(draft.dataset) ? draft.dataset.slice(0, 30) : []).flatMap((value, index) => (['label', 'value'] as const).flatMap<SettingField>(key => {
            if (!value || typeof value !== 'object') return [];
            return [{
                label: noun + ' ' + (index + 1) + (key === 'label' ? ' 标签' : ' 值'), kind: 'text', current: rowValue(value, key),
                write(target, text) {
                    if (!timeline) changeControlOption(target, index, key, String(text));
                    else (target.dataset as DataRecord[])[index][field(option, key)] = text;
                },
            }];
        })),
    });
    const toggle = (open: boolean) => { setOpen(open); if (!open) { setStaged(null); setError(''); } };
    return <><Button size="sm" disabled={disabled} onClick={() => toggle(true)}>{timeline ? '编辑节点数据' : '编辑选项'}</Button><Dialog open={open} onOpenChange={toggle}><DialogContent title={timeline ? '编辑节点数据' : '自定义选项'} headerActions={ai.action} description="标签与值分别编辑。AI 建议确认后应用到当前组件。" className="control-options-editor">
        {ai.panel}
        {staged && JSON.stringify(staged.dataset) !== JSON.stringify(rows) && <div className="dialog-actions"><Button size="sm" disabled={disabled} onClick={() => {
            try {
                if (JSON.stringify(staged.base) !== JSON.stringify(rows)) throw Error('选项已经变化，请关闭后重新生成建议。');
                update(draft => { draft.dataset = staged.dataset; }); toggle(false);
            } catch (reason) { setError(reason instanceof Error ? reason.message : '应用修改失败'); }
        }}>确认 AI 修改</Button></div>}
        {error && <p role="alert">{error}</p>}
        {rows.map((value, index) => <div key={index + ':' + JSON.stringify(value)} className="control-option-row">
            <CommitInput label={noun + ' ' + (index + 1) + ' 标签'} value={rowValue(value, 'label')} onCommit={value => changeRow(index, 'label', value)} />
            <CommitInput label={noun + ' ' + (index + 1) + ' 值'} value={rowValue(value, 'value')} onCommit={value => changeRow(index, 'value', value)} />
            <Button size="sm" disabled={radio && rows.length <= 1} onClick={() => update(draft => {
                const current = Array.isArray(draft.dataset) ? draft.dataset : [];
                if (!radio || current.length > 1) draft.dataset = current.filter((_, position) => position !== index);
            })}>删除{noun} {index + 1}</Button>
        </div>)}<div className="dialog-actions"><Button size="sm" onClick={() => update(draft => {
            const current = Array.isArray(draft.dataset) ? draft.dataset : [], index = current.length + 1;
            const next: Record<string, unknown> | unknown[] = timeline && Array.isArray(current[0]) ? [] : {};
            (next as Record<string, unknown>)[field(draft, 'label')] = radio ? '选项' + index : '';
            (next as Record<string, unknown>)[field(draft, 'value')] = radio ? String(index) : '';
            draft.dataset = [...current, next];
        })}>添加{noun}</Button><Button size="sm" onClick={() => toggle(false)}>关闭{noun}编辑</Button></div>
    </DialogContent></Dialog></>;
}
