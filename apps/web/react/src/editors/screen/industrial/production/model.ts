import type { InsightTheme } from '../../charts/analysis/types';

export interface ProductionOption {
    heading: string;
    themePreset: InsightTheme;
    density: 'compact' | 'standard' | 'comfortable';
    dataMode: 'pending' | 'sample' | 'bound';
    sceneRef: string;
    featureRef: string;
    showBranches: boolean;
    showCargo: boolean;
    showDetails: boolean;
    currentTime: number | null;
    currentStage: string | null;
    isPlaying: boolean;
}

export function clockLabel(seconds?: number) {
    if (seconds === undefined || !Number.isFinite(seconds)) return '—';
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
