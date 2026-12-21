export type DataRecord = Record<string, unknown>;

export type LayoutPosition = 'inherit' | 'flow' | 'absolute' | 'fixed';
export type LayoutSize =
    | { mode: 'px' | 'percent' | 'fill'; value: number }
    | { mode: 'auto' };

export interface LayoutItem {
    position?: LayoutPosition;
    width?: LayoutSize;
    height?: LayoutSize;
    aspectRatio?: number;
    horizontalAnchor?: 'left' | 'right';
    verticalAnchor?: 'top' | 'bottom';
}

export interface ScreenComponent extends DataRecord {
    id: string;
    key?: string;
    chartConfig?: DataRecord & { key?: string; title?: string };
    attr: DataRecord & { x: number; y: number; w: number; h: number };
    option: DataRecord;
    styles?: DataRecord;
    groupList?: ScreenComponent[];
    childrenList?: ScreenComponent[];
    layoutItem?: LayoutItem;
    sharedComponent?: SharedComponentLink;
}

export interface SharedComponentLink {
    id: string;
    members: Record<string, string>;
}

export interface SharedComponentDefinition {
    id: string;
    name: string;
    version: number;
    root: ScreenComponent;
}

export interface ScreenDocument extends DataRecord {
    editCanvasConfig: DataRecord & { width: number; height: number; layoutMode?: 'free' | 'flow' };
    componentList: ScreenComponent[];
    requestGlobalConfig: DataRecord;
}

export type CommandOrigin = 'user' | 'agent' | 'system';
export interface CommandInfo { label: string; origin?: CommandOrigin; turnId?: string }
export interface SaveRequest {
    projectId: string;
    pageUid: string;
    contentJson: string;
    expectedRevision: number;
    signal: AbortSignal;
}
export interface SaveReceipt { draftRevision: number; contentJson?: string }
export type PersistDocument = (request: SaveRequest) => Promise<SaveReceipt>;
export type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'failed';

export interface ScreenSnapshot {
    document: ScreenDocument;
    selection: readonly string[];
    version: number;
    draftRevision: number;
    dirty: boolean;
    canUndo: boolean;
    canRedo: boolean;
    saveState: SaveState;
    committing: boolean;
    agentExecuting: boolean;
    error: Error | null;
}
