export interface SceneLegendSource {
    ref: string;
    name: string;
    kind: 'categories' | 'heatmap';
    visible: boolean;
    controllable?: boolean;
    entries: Array<{
        ref: string;
        name: string;
        color: string | null;
        count: number | null;
        visible: boolean;
        filter?: 'layer';
    }>;
    stops: Array<{
        stop: number;
        value: number;
        color: string;
    }>;
}
