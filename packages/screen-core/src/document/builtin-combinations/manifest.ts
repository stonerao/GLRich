import type { DataRecord, ScreenComponent } from '../types.js';
interface EventTrigger {
    key: string;
    label: string;
    params: DataRecord[];
}
export interface BlockParameterTarget {
    componentId: string;
    path: string;
}
export interface ComponentBlockManifest {
    schemaVersion: 'glrich.component-block/v1';
    key: string;
    version: number;
    slots: string[];
    scope: string;
    parameters: Array<{
        key: string;
        label: string;
        type: 'string' | 'enum';
        values?: string[];
        targets: BlockParameterTarget[];
    }>;
    channels: Array<{
        key: string;
        type: 'selection' | 'filters' | 'time';
        name: string;
        targets: BlockParameterTarget[];
    }>;
    events: Array<{
        key: string;
        label: string;
        componentId: string;
        triggerKey: string;
        params: DataRecord[];
    }>;
}
export function createBlockManifest(block: {
    key: string;
    version: number;
}, root: ScreenComponent, nodes: Array<{
    key: string;
    component: ScreenComponent;
}>, slots: string[]): ComponentBlockManifest {
    const parameters: ComponentBlockManifest['parameters'] = [{
        key: 'name', label: '区块名称', type: 'string', targets: [{ componentId: root.id, path: 'chartConfig.title' }]
    }];
    const presets = [
        { key: 'themePreset', label: '主题', values: ['bi-light', 'industrial-dark', 'command-dark'] },
        { key: 'density', label: '密度', values: ['compact', 'standard', 'comfortable'] },
        { key: 'timeZone', label: '业务时区' }
    ];
    for (const preset of presets) {
        const targets = nodes.filter(({ component }) => typeof component.option[preset.key] === 'string')
            .map(({ component }) => ({ componentId: component.id, path: `option.${preset.key}` }));
        if (targets.length)
            parameters.push({ ...preset, type: preset.values ? 'enum' : 'string', targets });
    }
    for (const { key, component } of nodes) {
        if (typeof component.option.heading === 'string')
            parameters.push({
                key: `${key}.heading`, label: `${component.chartConfig?.title}标题`, type: 'string',
                targets: [{ componentId: component.id, path: 'option.heading' }]
            });
    }
    const channels: ComponentBlockManifest['channels'] = [];
    const scopeTypes = { interactionScope: 'selection', filterScope: 'filters', timeScope: 'time' } as const;
    for (const { component } of nodes)
        for (const [field, type] of Object.entries(scopeTypes)) {
            const name = component.option[field];
            if (typeof name !== 'string' || !name)
                continue;
            let channel = channels.find(channel => channel.type === type && channel.name === name);
            if (!channel) {
                channel = { key: `${type}:${name}`, type, name, targets: [] };
                channels.push(channel);
            }
            channel.targets.push({ componentId: component.id, path: `option.${field}` });
        }
    return {
        schemaVersion: 'glrich.component-block/v1', key: block.key, version: block.version,
        slots: [...slots], scope: 'dashboard-entities', parameters, channels,
        events: nodes.flatMap(({ key, component }) => ((component.chartConfig?.eventTriggers || []) as EventTrigger[]).map(trigger => ({
            key: `${key}/${trigger.key}`, label: `${component.chartConfig?.title}：${trigger.label}`,
            componentId: component.id, triggerKey: trigger.key, params: trigger.params.map(param => ({ ...param }))
        })))
    };
}
