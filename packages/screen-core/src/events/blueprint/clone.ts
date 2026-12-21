import { record } from '../../document/tree.js';
import type { DataRecord, ScreenComponent } from '../../document/types.js';
import { compileBlueprintToEvents } from './compiler/compileBlueprint.js';
import { migrateLegacyEventsToBlueprint, normalizeBlueprintForComponent, readComponentBlueprint } from './compiler/migrateBlueprint.js';
import { EventLife } from './enums.js';
import { parseComponentPropertyPath } from './parameters/paths.js';

function remapPropertyPaths(value: string, ids: ReadonlyMap<string, string>): string {
    return value.split(',').map(raw => {
        const path = raw.trim();
        if (!path) return raw;
        const { componentId } = parseComponentPropertyPath(path), next = ids.get(componentId);
        return next ? raw.replace(componentId, () => next) : raw;
    }).join(',');
}

function remapParameterSources(value: unknown, ids: ReadonlyMap<string, string>) {
    if (Array.isArray(value)) {
        value.forEach(item => remapParameterSources(item, ids));
        return;
    }
    const config = record(value);
    if (config.sourceType === 'component' && typeof config.sourceValue === 'string')
        config.sourceValue = remapPropertyPaths(config.sourceValue, ids);
    Object.values(config).forEach(item => {
        if (item && typeof item === 'object') remapParameterSources(item, ids);
    });
}

export function remapClonedBlueprint(component: ScreenComponent, ids: ReadonlyMap<string, string>) {
    const events = record(component.events), stored = readComponentBlueprint(component);
    const legacy = ['baseEvent', 'advancedEvents'].some(group =>
        Object.values(record(events[group])).some(code => typeof code === 'string' && code.includes('// CONFIG:'))
    );
    if (!stored && !legacy) return;
    const blueprint = stored ? normalizeBlueprintForComponent(stored, component) : migrateLegacyEventsToBlueprint(component, []);
    for (const node of blueprint.nodes) {
        const data = node.data;
        data.targetComponents = data.targetComponents?.map(id => ids.get(id) || id);
        for (const condition of data.simpleConditions || []) {
            if (condition.leftType === 'component' && typeof condition.leftValue === 'string') condition.leftValue = remapPropertyPaths(condition.leftValue, ids);
            if (condition.rightType === 'component' && typeof condition.rightValue === 'string') condition.rightValue = remapPropertyPaths(condition.rightValue, ids);
        }
        remapParameterSources(data.actionConfig, ids);
    }
    const generated = compileBlueprintToEvents(blueprint);
    const next: DataRecord = { ...events, blueprint };
    // 只刷新蓝图拥有的触发器，手写脚本和场景内部身份继续按原内容保存。
    for (const flow of blueprint.flows) {
        const group = (Object.values(EventLife) as string[]).includes(flow.trigger) ? 'advancedEvents' : 'baseEvent';
        next[group] = { ...record(next[group]), [flow.trigger]: generated[group][flow.trigger] };
    }
    component.events = next;
}
