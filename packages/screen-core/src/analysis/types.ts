export type AnalysisRow = Record<string, unknown>;
export type AnalysisAggregate = 'sum' | 'average' | 'min' | 'max' | 'count';
export interface AnalysisSelection {
    kind: 'rows' | 'range' | 'cell' | 'node' | 'time';
    label: string;
    rows: AnalysisRow[];
    value?: unknown;
    range?: [number, number];
    entityValues?: unknown[];
    recordValues?: unknown[];
    filterScope?: string;
}

export interface InsightTimeMessage {
    sourceId: string;
    mode: 'live' | 'history';
    range: [number, number] | null;
    cursor: number | null;
    playing: boolean;
    timeZone: string;
    sample?: boolean;
}
