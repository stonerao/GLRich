import type { Cell } from './state';
import type { createCanvasClock } from './clock';

export interface EngineContext {
    component: Cell<{ id: string; option: Record<string, any>; attr: { w: number; h: number }; request?: Record<string, any> }>;
    host: Cell<HTMLDivElement | undefined>;
    canvas: Cell<HTMLCanvasElement | undefined>;
    tooltip: Cell<HTMLDivElement | undefined>;
    clock: ReturnType<typeof createCanvasClock>;
    events: Record<string, (event: Record<string, any>) => void>;
}
export interface CanvasLegendControl { key: string; label: string; description: string; x: number; y: number; width: number; height: number; pressed?: boolean; disabled: boolean }
export interface CanvasEngine {
    render: () => void;
    reset: () => void;
    move: (event: MouseEvent) => void;
    leave: () => void;
    click: (event: MouseEvent) => void;
    hit: (event: MouseEvent) => Record<string, unknown> | null;
    tooltipVisible: Cell<boolean>;
    tooltipData: Readonly<Cell<any>>;
    tooltipStyle: Readonly<Cell<any>>;
    tooltipConfigComputed: Readonly<Cell<any>>;
    start?: () => void;
    stop?: () => void;
    tools?: Readonly<Cell<any>>;
    containerStyle?: Readonly<Cell<any>>;
    zoomStart?: Cell<number>;
    zoomEnd?: Cell<number>;
    scrollSize?: Readonly<Cell<{ width: number; height: number }>>;
    legendControls?: Readonly<Cell<CanvasLegendControl[]>>;
    activateLegend?: (key: string) => void;
}
