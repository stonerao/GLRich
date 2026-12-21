import type { ScreenComponent } from '@w3d/screen-core';
import type { ValueFieldDefinition } from '@w3d/ui';

export interface LayoutField {
    scope: 'option' | 'containerConfig'; path: string; label: string; group: string;
    kind: ValueFieldDefinition['kind']; min?: number; max?: number; step?: number;
    options?: { value: string | number; label: string }[]; handler?: string;
}
export interface LayoutControls {
    fields: LayoutField[]; actions: { label: string; handler: string }[];
    apply: (component: ScreenComponent, name: string, value?: unknown) => void;
    visible: (component: ScreenComponent, field: string) => boolean;
}
