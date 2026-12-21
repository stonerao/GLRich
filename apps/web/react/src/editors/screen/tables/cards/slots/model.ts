import { record, type DataRecord, type Rect, type ScreenComponent } from '@w3d/screen-core';
import { slotConfigs } from '../../Fields';
import { cardDataset } from '../data';
import { isPausedTableSample } from '../../../data/source-state';

export function cardSlotFields(component: ScreenComponent) {
    const config = isPausedTableSample(component) ? {} : record(record(component.request).dataModelConfig), aliases = record(config.fieldAliasMap), mapping = record(config.encodeMapping);
    const mapped = mapping.fields ? (Array.isArray(mapping.fields) ? mapping.fields : [mapping.fields]).filter(Boolean).map(String) : Object.keys(aliases);
    const dataset = cardDataset(component.option.dataset, component), available = dataset.rows.length ? Object.keys(dataset.rows[0]) : dataset.dimensions;
    return mapped.length ? mapped.map(value => ({ value, label: String(aliases[value] || value) })) : available.map(value => ({ value, label: value }));
}

export function updateCardSlot(option: DataRecord, id: string, update: (slot: DataRecord) => void) {
    const slot = (Array.isArray(option.slots) ? option.slots : []).find(slot => record(slot).id === id);
    if (!slot) throw Error('槽位已不存在');
    update(record(slot));
}

export function setCardSlotType(slot: DataRecord, type: string) {
    slot.type = type;
    const key = type + 'Config';
    if (!slot[key]) slot[key] = structuredClone(slotConfigs[key]);
}

export function slotGestureRect(rect: Rect, x: number, y: number, width: number, height: number, direction: 'move' | 'right' | 'bottom' | 'corner'): Rect {
    if (direction === 'move') return { ...rect, x: Math.max(0, Math.min(width - rect.w, Math.round(rect.x + x))), y: Math.max(0, Math.min(height - rect.h, Math.round(rect.y + y))) };
    return {
        ...rect,
        w: direction === 'bottom' ? rect.w : Math.max(20, Math.min(width - rect.x, Math.round(rect.w + x))),
        h: direction === 'right' ? rect.h : Math.max(20, Math.min(height - rect.y, Math.round(rect.h + y)))
    };
}
