import { createDataAccessCatalog } from '@w3d/model';
import { asRecord } from './document.js';
import type { Config } from './types.js';

export function patchDataSourceDraft(source: Config, patch: Config, componentType: string): Config {
    const next = { ...source, ...patch };
    if (!Object.hasOwn(patch, 'mode')) return next;
    const hasProperty = [...(Array.isArray(next.bindProperties) ? next.bindProperties : []), next.bindProperty].some(value => String(value || '').trim());
    const methods = [...(Array.isArray(next.methodBindings) ? next.methodBindings : []), next.methodBinding].map(asRecord);
    if (hasProperty || methods.some(method => String(method.methodName || '').trim())) return next;
    const mode = String(next.mode), guide: { property?: string; method?: string } | null = mode === 'data-access' ? createDataAccessCatalog(() => componentType).getCurrentComponentDataAccessGuide() :
        componentType === 'TrafficRoadsideDeviceManager' && ['http', 'websocket', 'mqtt', 'local', 'public-source'].includes(mode) ? { method: 'updateData' } : null;
    if (guide?.method) {
        const binding = { ...methods[0], enabled: true, methodName: guide.method, passMode: 'finalValue' };
        return { ...next, methodBindings: [binding], methodBinding: { ...asRecord(next.methodBinding), ...binding } };
    }
    return guide?.property ? { ...next, bindProperties: [guide.property], bindProperty: guide.property } : next;
}
