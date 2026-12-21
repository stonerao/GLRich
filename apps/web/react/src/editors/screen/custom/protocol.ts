import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
export function customEventPayload(value: unknown): DataRecord {
    return { ...Object(value), ...(value === null || typeof value !== 'object' ? { value } : {}) };
}

export function customEventEnvelope(component: ScreenComponent, value: unknown): DataRecord {
    return { ...customEventPayload(value), componentId: component.id, componentKey: component.chartConfig?.chartKey || component.key, timestamp: Date.now() };
}
