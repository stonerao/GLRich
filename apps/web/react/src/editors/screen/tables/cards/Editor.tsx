import { useState } from 'react';
import { Button, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import type { EditOption } from '../../charts/Fields';
import { slotConfigs } from '../Fields';
import type { CardListOption } from './types';
import { CardSlotFields } from './slots/Fields';
import { CardSlotPreview } from './slots/Preview';
import { cardSlotFields, updateCardSlot } from './slots/model';

export function CardSlotsEditor({ input, option, edit }: { input: ScreenInspectorProps; option: CardListOption; edit: EditOption }) {
    const [selected, setSelected] = useState<string | null>(null), index = option.slots.findIndex(slot => slot.id === selected), slot = option.slots[index];
    return <div className="screen-card-editor">
        <CardSlotPreview component={input.component} option={option} selected={selected} select={setSelected} disabled={input.disabled} updateRect={(id, rect) => edit(draft => updateCardSlot(draft, id, slot => Object.assign(slot, rect)))} />
        {!cardSlotFields(input.component).length && <p className="muted">请先在数据配置中选择数据字段</p>}
        <div className="dialog-actions"><Button size="sm" disabled={input.disabled} onClick={() => {
            const id = crypto.randomUUID();
            edit(draft => { draft.slots = [...(Array.isArray(draft.slots) ? draft.slots : []), { id, type: 'text', field: '', x: 10, y: 10, w: 100, h: 30, textConfig: structuredClone(slotConfigs.textConfig) }]; });
            setSelected(id);
        }}>添加槽位</Button><Select label="选择槽位" value={selected ? JSON.stringify(['slot', selected]) : 'none'} options={[{ value: 'none', label: '选择槽位' }, ...option.slots.map(item => ({ value: JSON.stringify(['slot', item.id]), label: item.field || item.id }))]} disabled={input.disabled} onValueChange={value => setSelected(value === 'none' ? null : JSON.parse(value)[1])} /></div>
        {slot && <><CardSlotFields input={input} slot={slot as unknown as DataRecord} index={index} edit={edit} /><Button size="sm" disabled={input.disabled} onClick={() => {
            edit(draft => { draft.slots = (Array.isArray(draft.slots) ? draft.slots : []).filter(item => record(item).id !== slot.id); });
            setSelected(null);
        }}>删除当前槽位</Button></>}
    </div>;
}
