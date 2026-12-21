import type { AnalysisSelection } from '@w3d/screen-core';
import type { InsightTheme } from '../../../charts/analysis/types';
import type { EntityLocationFields } from '../../../monitor/entity-location';

export interface SceneControlOption {
    heading: string;
    themePreset: InsightTheme;
    density: 'compact' | 'standard' | 'comfortable';
    sceneRef: string;
    dataMode?: 'pending' | 'sample' | 'bound';
    followSelection?: boolean;
    interactionScope?: string;
    filterScope?: string;
    selectionFields?: EntityLocationFields;
    controlMode?: string;
    featureRef?: string;
}

export function operationFeature<T extends { ref: string }>(candidates: T[], configured: string, selection: AnalysisSelection | null | undefined, field: string) {
    const refs = selection?.rows.map(row => row[field]) || [], selected = selection?.entityValues?.length ? refs : [];
    if (selected.length && selected.some(ref => typeof ref !== 'string' || !ref)) return { target: null, error: '所选对象缺少明确的场景功能映射' };
    if (new Set(selected).size > 1) return { target: null, error: '所选对象映射多个场景功能，请明确目标' };
    if (configured && selected.length && selected[0] !== configured) return { target: null, error: '所选对象与绑定的场景功能不一致' };
    const ref = configured || selected[0], matches = ref ? candidates.filter(item => item.ref === ref) : selection?.entityValues?.length ? [] : candidates;
    return matches.length === 1 ? { target: matches[0], error: '' } : { target: null, error: matches.length ? '存在多个场景功能，请明确选择' : '请绑定已有场景功能及业务映射' };
}
