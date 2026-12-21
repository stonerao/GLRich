import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../types';
import { sourceMode } from '../data/request';
import { catalogFields, datasetFields } from './fields';
import type { SettingField } from './model';
import { useSettingsAI } from './useSettingsAI';

export function useOptionSettingsAI({ component, session, disabled, active, area, option, update, blockedReason, extraFields, staticData = false }:
    ScreenInspectorProps & { active?: boolean; area: string; option: DataRecord; update(value: DataRecord): void; blockedReason?: string; staticData?: boolean; extraFields?(value: DataRecord): SettingField[] }) {
    const local = staticData && sourceMode(component.request) === 0;
    return useSettingsAI({
        component, session, disabled, active, area, draft: option, update, blockedReason,
        revisionContext: String(sourceMode(component.request)),
        fields: value => [...(extraFields?.(value) ?? []), ...catalogFields(component, value, local),
            ...(local ? datasetFields(value, ['dataset']) : [])],
    });
}
