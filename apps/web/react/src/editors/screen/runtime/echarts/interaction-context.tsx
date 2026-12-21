import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import type { ChartInteractionSnapshot } from './interaction';

export interface SavedChartInteraction { key: string; option: DataRecord; snapshot: ChartInteractionSnapshot }
export type ChartInteractionCache = { current: SavedChartInteraction | null };
const Context = createContext<ChartInteractionCache | null>(null);

export function ChartInteractionScope({ children, owner }: { children: ReactNode; owner?: object }) {
    const cache = useMemo<ChartInteractionCache>(() => ({ current: null }), [owner]);
    return <Context value={cache}>{children}</Context>;
}

export function useChartInteractionCache() { return useContext(Context); }
