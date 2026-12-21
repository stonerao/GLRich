import type { ReactNode } from 'react';
import type { DataRecord, ScreenComponent, ScreenSession } from '@w3d/screen-core';
import type { ScreenComponentLoader } from './load-component';

export interface ScreenRendererProps { component: ScreenComponent; canvas?: DataRecord; editing?: boolean; selected?: boolean; interacting?: boolean; previewing?: boolean; dataState?: { remote: boolean; loading: boolean; error: string; requestIdentity?: string; updatedAt?: string; response?: unknown; refresh?: () => void }; renderChildren?: (children: ScreenComponent[], size?: { w: number; h: number }) => ReactNode }
export interface ScreenInspectorProps { component: ScreenComponent; session: ScreenSession; disabled?: boolean; sceneEditorRequest?: { componentId: string; handled: () => void } }
export interface ScreenRendererDefinition {
    Renderer: ScreenComponentLoader<ScreenRendererProps>;
    Inspector: ScreenComponentLoader<ScreenInspectorProps>;
    option: DataRecord;
    attr?: Partial<ScreenComponent['attr']>;
    preview?: DataRecord;
    createOption?: () => DataRecord;
    createDefaults?: () => { option: DataRecord; attr?: Partial<ScreenComponent['attr']>; preview?: DataRecord; containerConfig?: DataRecord };
    hasNativeInteraction?: boolean;
    ownsContainerBody?: boolean;
}
