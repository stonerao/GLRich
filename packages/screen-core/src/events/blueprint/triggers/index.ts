import { record } from '../../../document/tree.js';
import type { ScreenComponent } from '../../../document/types.js';
import { EventLife } from '../enums.js';
import { extractTriggersFromComponent, type TriggerDefinition } from '../parameters/interact.js';
import type { TriggerOption } from '../types.js';
import { svgMapTriggers } from './svgMap.js';
import catalog from './catalog.json' with { type: 'json' };

const definitions = catalog as unknown as { global: TriggerDefinition[]; components: Record<string, TriggerDefinition[]> };
const componentTriggers = { ...definitions.components, VSvgMap3D: svgMapTriggers } as Record<string, TriggerDefinition[]>;
const catalogAliases: Record<string, string> = { VBarCompare: 'EBarComparative', VBarComparative: 'EBarComparative' };

export function baseEventDefinitions(component: ScreenComponent): TriggerDefinition[] {
    const chartKey = String(component.chartConfig?.chartKey || 'V' + component.key);
    const triggers = new Map(definitions.global.map((item) => [item.key, item]));
    triggers.set('change', { key: 'change', label: '值变化', category: 'data', global: true, order: 11, params: [] });
    for (const item of componentTriggers[catalogAliases[chartKey] || chartKey] || []) triggers.set(item.key, { ...item, componentKey: chartKey });
    if (chartKey === 'VW3DEditor') triggers.set('w3dSelect', {
        key: 'w3dSelect', label: '三维选中', category: 'custom', componentKey: chartKey,
        params: triggers.get('w3dSelectionChange')?.params || []
    });
    for (const item of extractTriggersFromComponent(component)) {
        if (!triggers.has(item.key)) triggers.set(item.key, item);
    }
    const manifest = record(component.option.manifest).events;
    const declared = [
        ...(Array.isArray(manifest) ? manifest : []),
        ...(Array.isArray(component.chartConfig?.eventTriggers) ? component.chartConfig.eventTriggers : [])
    ];
    for (const value of declared) {
        const item = record(value), key = String(item.key || '');
        if (!key) continue;
        triggers.set(key, {
            ...item,
            key,
            label: String(item.label || key),
            category: 'custom',
            componentKey: chartKey,
            params: Array.isArray(item.params) ? item.params : []
        });
    }
    const events = record(component.events), blueprint = record(events.blueprint);
    for (const value of Array.isArray(blueprint.flows) ? blueprint.flows : []) {
        const flow = record(value), key = String(flow.trigger || '');
        if (key && !triggers.has(key)) triggers.set(key, {
            key, label: String(flow.triggerLabel || key), category: 'custom', params: []
        });
    }
    for (const [key, code] of Object.entries(record(events.baseEvent))) {
        if (typeof code === 'string' && !triggers.has(key)) triggers.set(key, { key, label: key, category: 'custom', params: [] });
    }
    const lifecycle = new Set<string>(Object.values(EventLife));
    return [...triggers.values()].filter((item) => !lifecycle.has(item.key)).sort((left, right) => (left.order ?? 100) - (right.order ?? 100));
}

export const advancedEventLabels = { vnodeBeforeMount: '渲染之前', vnodeMounted: '渲染之后' };

export function blueprintTriggers(component: ScreenComponent): TriggerOption[] {
    const base = record(record(component.events).baseEvent);
    const available = baseEventDefinitions(component).filter(item => !Object.hasOwn(base, item.key) || typeof base[item.key] === 'string');
    return [
        ...available.map(item => ({
            value: item.key,
            label: available.filter(other => other.label === item.label).length > 1 ? item.label + ' · ' + item.key : item.label,
            source: item.global ? 'global' as const : item.componentKey ? 'component' as const : 'legacy' as const
        })),
        ...Object.entries(advancedEventLabels).map(([value, label]) => ({ value, label, source: 'lifecycle' as const }))
    ];
}
