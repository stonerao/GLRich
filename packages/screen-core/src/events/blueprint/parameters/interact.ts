import { InteractEventOn, type InteractActionsType } from '../enums.js';
export interface TriggerParamDefinition {
    /** 参数标识 */
    key: string;
    /** 显示名称 */
    label: string;
    /** 参数类型 */
    type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any';
    /** 参数描述 */
    description?: string;
    /** 是否必需 */
    required?: boolean;
    /** 默认值 */
    defaultValue?: any;
}

export interface TriggerDefinition {
    /** 触发器唯一标识 */
    key: string;
    /** 显示名称 */
    label: string;
    /** 触发器描述 */
    description?: string;
    /** 所属组件类型（undefined 表示全局触发器） */
    componentKey?: string;
    /** 触发器分类 */
    category: 'dom' | 'data' | 'lifecycle' | 'custom';
    /** 触发器携带的参数定义 */
    params: TriggerParamDefinition[];
    /** 是否为全局触发器（所有组件都可用） */
    global?: boolean;
    /** 排序权重（数字越小越靠前） */
    order?: number;
}
export function convertInteractToTrigger(interact: InteractActionsType, componentKey: string): TriggerDefinition[] {
    const triggers: TriggerDefinition[] = [];

    // 遍历 componentEmitEvents 中的每个事件类型
    if (interact.componentEmitEvents) {
        const eventEntries = Object.entries(interact.componentEmitEvents);

        if (eventEntries.length === 0) {
            return triggers;
        }

        // 如果只有一个事件类型，直接生成触发器
        if (eventEntries.length === 1) {
            const [eventKey, params] = eventEntries[0];
            const triggerKey = `${componentKey}:${eventKey}`;

            const trigger: TriggerDefinition = {
                key: triggerKey,
                label: interact.interactName || eventKey,
                category: interact.interactType === InteractEventOn.CLICK ? 'dom' : 'custom',
                componentKey,
                order: 50,
                params: (params as any[]).map((p) => ({
                    key: p.value,
                    label: p.label,
                    type: 'any' as const
                }))
            };

            triggers.push(trigger);
        } else {
            // 多个事件类型时，只生成一个触发器，使用第一个 eventKey
            // 合并所有参数（去重）
            const [firstEventKey] = eventEntries[0];
            const triggerKey = `${componentKey}:${firstEventKey}`;

            // 收集所有参数并去重
            const allParams = new Map<string, { key: string; label: string; type: 'any' }>();
            eventEntries.forEach(([, params]) => {
                (params as any[]).forEach((p) => {
                    if (!allParams.has(p.value)) {
                        allParams.set(p.value, {
                            key: p.value,
                            label: p.label,
                            type: 'any' as const
                        });
                    }
                });
            });

            const trigger: TriggerDefinition = {
                key: triggerKey,
                label: interact.interactName || firstEventKey,
                category: interact.interactType === InteractEventOn.CLICK ? 'dom' : 'custom',
                componentKey,
                order: 50,
                params: Array.from(allParams.values())
            };

            triggers.push(trigger);
        }
    }

    return triggers;
}

export function convertInteractActions(
    interactActions: InteractActionsType[],
    componentKey: string
): TriggerDefinition[] {
    const triggers: TriggerDefinition[] = [];

    interactActions.forEach((interact) => {
        triggers.push(...convertInteractToTrigger(interact, componentKey));
    });

    return triggers;
}

export function extractTriggersFromComponent(component: any): TriggerDefinition[] {
    const componentKey = component.chartConfig?.chartKey || component.key;
    const interactActions = component.interactActions;

    if (!interactActions || !Array.isArray(interactActions)) {
        return [];
    }

    return convertInteractActions(interactActions, componentKey);
}

export function mergeTriggerParams(
    existing: TriggerParamDefinition[],
    newParams: TriggerParamDefinition[]
): TriggerParamDefinition[] {
    const merged = [...existing];
    const existingKeys = new Set(existing.map((p) => p.key));

    newParams.forEach((param) => {
        if (!existingKeys.has(param.key)) {
            merged.push(param);
            existingKeys.add(param.key);
        }
    });

    return merged;
}

export function createTrigger(
    key: string,
    label: string,
    params: Array<{ key: string; label: string; type?: TriggerParamDefinition['type'] }>,
    options?: Partial<TriggerDefinition>
): TriggerDefinition {
    return {
        key,
        label,
        category: 'custom',
        order: 50,
        params: params.map((p) => ({
            key: p.key,
            label: p.label,
            type: p.type || 'any'
        })),
        ...options
    };
}

export const ChartTriggerParams = {
    /** 基础点击参数 */
    click: [
        { key: 'name', label: '数据名称', type: 'string' as const },
        { key: 'value', label: '数据值', type: 'any' as const },
        { key: 'dataIndex', label: '数据索引', type: 'number' as const }
    ],

    /** 系列相关参数 */
    series: [
        { key: 'seriesName', label: '系列名称', type: 'string' as const },
        { key: 'seriesIndex', label: '系列索引', type: 'number' as const },
        { key: 'seriesType', label: '系列类型', type: 'string' as const }
    ],

    /** 完整数据参数 */
    fullData: [
        { key: 'data', label: '完整数据', type: 'object' as const },
        { key: 'componentType', label: '组件类型', type: 'string' as const }
    ],

    /** 图例参数 */
    legend: [
        { key: 'name', label: '图例名称', type: 'string' as const },
        { key: 'selected', label: '选中状态', type: 'object' as const }
    ]
};

export function createChartClickTrigger(
    componentKey: string,
    label = '点击图表',
    extraParams?: TriggerParamDefinition[]
): TriggerDefinition {
    return createTrigger(
        `${componentKey}:click`,
        label,
        [
            ...ChartTriggerParams.click,
            ...ChartTriggerParams.series,
            ...ChartTriggerParams.fullData,
            ...(extraParams || [])
        ],
        { componentKey, order: 20 }
    );
}

export function createLegendClickTrigger(componentKey: string, label = '点击图例'): TriggerDefinition {
    return createTrigger(`${componentKey}:legendClick`, label, ChartTriggerParams.legend, { componentKey, order: 21 });
}
