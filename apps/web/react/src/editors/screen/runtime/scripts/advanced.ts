import type { DataRecord } from '@w3d/screen-core';
import { advancedEventLabels } from '@w3d/screen-core/blueprint';
import { validateEventScripts } from './base';

export { advancedEventLabels };
export type AdvancedEvent = keyof typeof advancedEventLabels;

export function compileAdvancedEvent(code: string, bindings: Record<string, unknown> = {}) {
    return new Function(...Object.keys(bindings), '"use strict"; return async function(e, components, node_modules) {\nconst { echarts } = node_modules;\n' + code + '\n}')(...Object.values(bindings));
}

export function validateAdvancedEvents(events: DataRecord) {
    return validateEventScripts(events, compileAdvancedEvent);
}
