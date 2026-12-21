import type { W3DProject } from '../types.js';
import { normalizeTrendState, type TrendState } from './state.js';

export interface TrendStateCommand { type: 'update_trend_state'; state: TrendState; expectedState?: unknown }
export function updateTrendState(project: W3DProject, command: TrendStateCommand): W3DProject {
    if (Object.hasOwn(command, 'expectedState') && project.trendState !== command.expectedState) throw new Error('趋势配置已变化，请重新打开');
    return { ...project, trendState: normalizeTrendState(structuredClone(command.state)) };
}
