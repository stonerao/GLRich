import type { ActionDefinition } from './constants/index.js';

export const BLUEPRINT_VERSION = 1;
export const BLUEPRINT_CODE_MARK = '// 蓝图配置';
export const BLUEPRINT_CONFIG_PREFIX = '// BLUEPRINT_CONFIG:';

export type BlueprintNodeType =
    'componentRoot' | 'eventTrigger' | 'condition' | 'sequence' | 'switch' | 'reroute' | 'action';

export type BlueprintEdgeKind = 'control' | 'data';

export type BlueprintPosition = {
    x: number;
    y: number;
};

export type BlueprintNodeData = {
    label: string;
    description?: string;
    trigger?: string;
    triggerLabel?: string;
    triggerSource?: 'global' | 'component' | 'legacy' | 'lifecycle';
    w3dTargetFilter?: W3DTargetFilterConfig;
    w3dEventOutputMappings?: W3DEventOutputMapping[];
    w3dEventSample?: Record<string, any>;
    conditionType?: 'none' | 'simple' | 'custom';
    customCondition?: string;
    simpleConditions?: BlueprintSimpleCondition[];
    sequenceCount?: number;
    switchExpression?: string;
    switchVariable?: string;
    switchCases?: BlueprintSwitchCase[];
    action?: ActionDefinition | null;
    actionConfig?: Record<string, any>;
    targetComponents?: string[];
};

export type W3DTargetFilterMode = 'all' | 'component' | 'componentType' | 'modelNode' | 'businessData';

export type W3DTargetBusinessRule = {
    field: string;
    operator: 'eq' | 'neq' | 'contains';
    value: string;
};

export type W3DTargetFilterConfig = {
    enabled: boolean;
    mode: W3DTargetFilterMode;
    componentIds?: string[];
    componentTypes?: string[];
    nodePaths?: string[];
    meshNames?: string[];
    objectUuids?: string[];
    businessRules?: W3DTargetBusinessRule[];
};

export type W3DEventOutputMapping = {
    label: string;
    outputPath: string;
    sourcePath?: string;
    componentId?: string;
    type?: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any';
    sample?: any;
};

export type BlueprintNode = {
    id: string;
    type: BlueprintNodeType;
    position: BlueprintPosition;
    data: BlueprintNodeData;
};

export type BlueprintEdge = {
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    kind?: BlueprintEdgeKind;
    type?: string;
    animated?: boolean;
    label?: string;
};

export type BlueprintFlow = {
    id: string;
    eventNodeId: string;
    trigger: string;
    triggerLabel: string;
    triggerSource?: 'global' | 'component' | 'legacy' | 'lifecycle';
    enabled: boolean;
};

export type ComponentEventBlueprint = {
    version: 1;
    componentId: string;
    componentKey: string;
    componentTitle: string;
    rootNodeId: string;
    flows: BlueprintFlow[];
    nodes: BlueprintNode[];
    edges: BlueprintEdge[];
    updatedAt?: number;
};

export type BlueprintScalar = string | number | boolean | null;

export type BlueprintSimpleCondition = {
    leftType: 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static';
    leftValue: BlueprintScalar;
    operator: string;
    comparisonMode?: 'typed';
    rightType: 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static';
    rightValue: BlueprintScalar;
};

export type BlueprintSwitchCase = {
    id: string;
    label: string;
    value: BlueprintScalar;
};

export type BlueprintValidationResult = {
    valid: boolean;
    errors: string[];
    warnings: string[];
};

export type TriggerOption = {
    label: string;
    value: string;
    source?: 'global' | 'component' | 'legacy' | 'lifecycle';
};

export function createBlueprintId(prefix = 'bp') {
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

export function deepClone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}
