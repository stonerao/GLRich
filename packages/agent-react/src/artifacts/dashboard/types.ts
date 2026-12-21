import type { ScreenDocument } from '@w3d/screen-core';
import type { AgentDashboardDataMode } from './schema';

export interface DashboardSelection { dataMode: AgentDashboardDataMode; candidateKey?: 'A' | 'B' | 'C' }
export interface PreparedDashboard { document: ScreenDocument; dataMode: AgentDashboardDataMode; inheritedData: boolean; componentCount: number; replaceCurrentRequired: boolean; detachedSceneSource: boolean }
