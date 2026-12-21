import { getAllEventTypes, getEventMetadata } from '@w3d/model';
import { createComponentMetadata } from '@w3d/components/catalog';
import type { Config } from '../../core/index.js';
import { normalizeEventTargetFilter } from './graph.js';

export function eventChoices(componentType: string) {
    const editor = getAllEventTypes().map(value => ({ value, label: getEventMetadata(value)?.displayName || value }));
    const base = [{ value: 'show', label: '显示' }, { value: 'hide', label: '隐藏' }, { value: 'visibilityChange', label: '可见性变化' }];
    const sdk = (createComponentMetadata(componentType)?.eventDefinitions || [])
        .filter(event => !event.source || event.source === 'sdk')
        .map(event => ({ value: event.name.trim(), label: event.title || event.name }));
    const options = new Map<string, { value: string; label: string }>();
    for (const option of [...editor, ...base, ...sdk]) {
        if (option.value && !options.has(option.value)) options.set(option.value, option);
    }
    return [...options.values()];
}

export function changeTriggerType(data: Config, eventType: string, componentType: string): Config {
    const next: Config = { ...data, eventType, label: eventChoices(componentType).find(option => option.value === eventType)?.label || eventType };
    const filter = normalizeEventTargetFilter(componentType, eventType, data.targetFilter);
    if (filter) next.targetFilter = filter;
    else delete next.targetFilter;
    return next;
}
