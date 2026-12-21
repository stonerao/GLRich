type PageParamType = { key: string; label?: string };
type ExposedProperty = { path: string; label: string; description?: string };
type VariableDefinition = { ref: { name: string }; description?: string; type: string };
export interface TreeOption {
    [key: string]: unknown;
    label: string;
    value: string;
    type?: string;
    sample?: any;
    description?: string;
    keywords?: string[];
    disabled?: boolean;
    children?: TreeOption[];
}

export interface ComponentPropertyOptionsParams {
    currentTrigger?: string;
    currentChartKey?: string;
    currentComponent?: any;
    currentComponentId?: string;
    componentList: any[];
    pageParams?: PageParamType[];
    variables?: VariableDefinition[];
    includeEventParams?: boolean;
    includeComponentProps?: boolean;
    includePageParams?: boolean;
    includeVariables?: boolean;
    includeStaticValue?: boolean;
    eventParamMode?: 'default' | 'w3d';
    w3dComponentIds?: string[];
    w3dComponentTypes?: string[];
    w3dEventSample?: Record<string, any>;
    w3dEventOutputMappings?: Array<{
        label?: string;
        outputPath?: string;
        sourcePath?: string;
        componentId?: string;
        type?: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'any';
        sample?: any;
    }>;
}
export interface ParameterOptionSources {
    getTrigger: (trigger: string, chartKey?: string) => any;
    extractTriggersFromComponent: (component: any) => any[];
    getW3DEventFieldDefinitions: (component: any, trigger: string) => any[];
    getW3DEventTreeOptions: (component: any, trigger: string, options: any) => TreeOption[];
}
export function parseTreeSelectValue(value: string): {
    sourceType: 'event' | 'component' | 'pageParam' | 'variable' | 'expression' | 'static';
    sourceValue: string;
} {
    if (!value) return { sourceType: 'event', sourceValue: 'value' };

    if (value.startsWith('event:')) {
        return { sourceType: 'event', sourceValue: value.replace('event:', '') };
    }
    if (value.startsWith('component:')) {
        return { sourceType: 'component', sourceValue: value.replace('component:', '') };
    }
    if (value.startsWith('pageParam:')) {
        return { sourceType: 'pageParam', sourceValue: value.replace('pageParam:', '') };
    }
    if (value.startsWith('variable:')) {
        return { sourceType: 'variable', sourceValue: value.replace('variable:', '') };
    }
    if (value.startsWith('expression:')) {
        return { sourceType: 'expression', sourceValue: value.replace('expression:', '') };
    }
    if (value === 'static:') {
        return { sourceType: 'static', sourceValue: '' };
    }

    return { sourceType: 'event', sourceValue: value };
}

export function buildTreeSelectValue(sourceType: string, sourceValue: string): string {
    if (sourceType === 'event') return `event:${sourceValue}`;
    if (sourceType === 'component') return `component:${sourceValue}`;
    if (sourceType === 'pageParam') return `pageParam:${sourceValue}`;
    if (sourceType === 'variable') return `variable:${sourceValue}`;
    if (sourceType === 'expression') return `expression:${sourceValue}`;
    if (sourceType === 'static') return 'static:';
    return sourceValue;
}
export function createParameterOptionBuilder(sources: ParameterOptionSources) {
    const { getTrigger, extractTriggersFromComponent, getW3DEventFieldDefinitions, getW3DEventTreeOptions } = sources;
    function createOption(label: string, value: string, description?: string, keywords: string[] = []): TreeOption {
        return { label, value, description, keywords };
    }

    function isCurrentValueProperty(prop: ExposedProperty) {
        const path = String(prop.path || '').toLowerCase();
        const label = String(prop.label || '').toLowerCase();

        return (
            path.includes('selectvalue') ||
            path.includes('selectedvalue') ||
            path.includes('currentvalue') ||
            path.includes('currentlabel') ||
            path.includes('currentindex') ||
            path.endsWith('option.value') ||
            path.endsWith('option.pagevalue') ||
            path.endsWith('option.pagesize') ||
            path.endsWith('option.tablabel') ||
            label.includes('当前值') ||
            label.includes('选中值') ||
            label.includes('当前标签') ||
            label.includes('当前页码') ||
            label.includes('每页条数')
        );
    }

    function generateComponentPropertyChildren(component: any, componentId: string): TreeOption[] {
        const chartKey = component?.chartConfig?.chartKey || '';
        const exposedProperties: ExposedProperty[] | undefined = component?.chartConfig?.exposedProperties;
        const children: TreeOption[] = [];

        if (Array.isArray(exposedProperties) && exposedProperties.length > 0) {
            exposedProperties.forEach((prop) => {
                const description = prop.description || `读取组件属性 ${prop.path}`;
                children.push(
                    createOption(prop.label, `component:${componentId}:${prop.path}`, description, [
                        prop.label,
                        prop.path
                    ])
                );
            });
            return children;
        }

        if (chartKey.includes('Select') && !chartKey.includes('TreeSelect')) {
            children.push(
                createOption('选中值', `component:${componentId}:option.selectValue`, '读取下拉组件当前选中值', [
                    'value',
                    'select'
                ]),
                createOption('选中标题', `component:${componentId}:__selectLabel__`, '读取下拉组件当前选中文本', [
                    'label',
                    'select'
                ])
            );
        } else if (chartKey.includes('TreeSelect')) {
            children.push(
                createOption('选中值', `component:${componentId}:option.selectValue`, '读取树选择组件当前选中值', [
                    'value',
                    'tree'
                ]),
                createOption('选中标题', `component:${componentId}:__selectLabel__`, '读取树选择组件当前选中文本', [
                    'label',
                    'tree'
                ])
            );
        } else if (chartKey.includes('Date') || (chartKey.includes('Time') && !chartKey.includes('Timeline'))) {
            children.push(
                createOption('格式化日期', `component:${componentId}:__formatDate__`, '读取格式化后的日期字符串', [
                    'date'
                ]),
                createOption('格式化开始日期', `component:${componentId}:__formatStartDate__`, '读取日期区间开始值', [
                    'start',
                    'date'
                ]),
                createOption('格式化结束日期', `component:${componentId}:__formatEndDate__`, '读取日期区间结束值', [
                    'end',
                    'date'
                ]),
                createOption('时间戳', `component:${componentId}:option.dataset`, '读取原始时间戳数据', ['timestamp']),
                createOption('开始时间戳', `component:${componentId}:__startTimestamp__`, '读取开始时间戳', [
                    'start',
                    'timestamp'
                ]),
                createOption('结束时间戳', `component:${componentId}:__endTimestamp__`, '读取结束时间戳', [
                    'end',
                    'timestamp'
                ])
            );
        } else if (chartKey.includes('Text')) {
            children.push(
                createOption('文本内容', `component:${componentId}:option.dataset`, '读取文本组件内容', [
                    'text',
                    'content'
                ])
            );
        } else if (
            chartKey.includes('Input') &&
            !chartKey.includes('Button') &&
            !chartKey.includes('Select') &&
            !chartKey.includes('Navigation') &&
            !chartKey.includes('Pagination') &&
            !chartKey.includes('Timeline')
        ) {
            children.push(
                createOption('输入值', `component:${componentId}:option.value`, '读取输入组件当前值', [
                    'input',
                    'value'
                ])
            );
        }

        return children;
    }

    function buildCommonEventChildren(): TreeOption[] {
        return [
            createOption('值 (value)', 'event:value', '最常用的事件值', ['value', '值']),
            createOption('名称 (name)', 'event:name', '最常用的名称字段', ['name', '名称']),
            createOption('数据对象 (data)', 'event:data', '事件附带的数据对象', ['data', '对象']),
            createOption('系列名 (seriesName)', 'event:seriesName', '图表事件中的系列名', ['series', '系列']),
            createOption('数据索引 (dataIndex)', 'event:dataIndex', '图表事件中的数据索引', ['index', '索引']),
            createOption('完整参数 (params)', 'event:params', '完整事件参数对象', ['params', '完整']),
            createOption('参数值 (params.value)', 'event:params.value', '从 params 中取值', ['params', 'value']),
            createOption('参数名称 (params.name)', 'event:params.name', '从 params 中取名称', ['params', 'name']),
            createOption('事件对象 (event)', 'event:event', '原始浏览器事件对象', ['event', '原始']),
            createOption('事件类型 (event.type)', 'event:event.type', '浏览器事件类型', ['type', 'click']),
            createOption('鼠标 X (event.clientX)', 'event:event.clientX', '鼠标横坐标', ['mouse', 'x']),
            createOption('鼠标 Y (event.clientY)', 'event:event.clientY', '鼠标纵坐标', ['mouse', 'y']),
            createOption('事件时间戳 (event.timeStamp)', 'event:event.timeStamp', '事件触发时间戳', [
                'time',
                'timestamp'
            ])
        ];
    }

    function pushUniqueEventOption(
        target: TreeOption[],
        addedKeys: Set<string>,
        key: string,
        label: string,
        description?: string
    ) {
        if (!key || addedKeys.has(key)) return;
        target.push(createOption(label, `event:${key}`, description || `当前触发器参数: ${key}`, [label, key]));
        addedKeys.add(key);
    }

    function appendDefaultEventOptions(options: TreeOption[], params: ComponentPropertyOptionsParams) {
        const { currentTrigger, currentChartKey, currentComponent } = params;

        const addedKeys = new Set<string>();
        const commonEventChildren = buildCommonEventChildren();
        commonEventChildren.forEach((item) => addedKeys.add(item.value.replace('event:', '')));

        const triggerEventChildren: TreeOption[] = [];
        const registryTrigger = currentTrigger ? getTrigger(currentTrigger, currentChartKey) : null;

        let interactTrigger: any = null;
        if (currentComponent?.interactActions && currentChartKey) {
            const triggers = extractTriggersFromComponent(currentComponent);
            interactTrigger =
                triggers.find((item) => item.key === currentTrigger) ||
                triggers.find((item) => item.key === `${currentChartKey}:data`) ||
                triggers[0];
        }

        const componentEventTriggers = currentComponent?.chartConfig?.eventTriggers;
        let configTrigger: any = null;
        if (Array.isArray(componentEventTriggers)) {
            configTrigger =
                componentEventTriggers.find((item: any) => item.key === currentTrigger) ||
                componentEventTriggers.find((item: any) => item.key === 'data') ||
                componentEventTriggers[0];
        }

        if (Array.isArray(configTrigger?.params)) {
            configTrigger.params.forEach((param: any) => {
                pushUniqueEventOption(triggerEventChildren, addedKeys, param.key, param.label);
            });
        } else if (Array.isArray(interactTrigger?.params)) {
            interactTrigger.params.forEach((param: any) => {
                pushUniqueEventOption(triggerEventChildren, addedKeys, param.key, param.label);
            });
        }

        if (Array.isArray(registryTrigger?.params)) {
            registryTrigger.params.forEach((param: any) => {
                pushUniqueEventOption(triggerEventChildren, addedKeys, param.key, param.label, param.description);
            });
        }

        getW3DEventFieldDefinitions(currentComponent, currentTrigger || '').forEach((param) => {
            pushUniqueEventOption(triggerEventChildren, addedKeys, param.key, param.label, param.description);
        });

        options.push({
            label: '常用事件参数',
            value: '_group_event_common',
            disabled: true,
            children: commonEventChildren
        });

        if (triggerEventChildren.length > 0) {
            options.push({
                label: '当前触发器参数',
                value: '_group_event_trigger',
                disabled: true,
                children: triggerEventChildren
            });
        }
    }

    function appendW3DEventOptions(options: TreeOption[], params: ComponentPropertyOptionsParams) {
        const w3dTreeOptions = getW3DEventTreeOptions(params.currentComponent, params.currentTrigger || '', {
            componentIds: params.w3dComponentIds,
            componentTypes: params.w3dComponentTypes,
            customFieldMappings: params.w3dEventOutputMappings,
            eventSample: params.w3dEventSample
        }) as TreeOption[];

        if (w3dTreeOptions.length > 0) {
            options.push(...w3dTreeOptions);
            return;
        }

        options.push({
            label: '三维事件字段',
            value: '_group_w3d_empty',
            disabled: true,
            children: [
                createOption('业务数据 (data)', 'event:data', '完整三维业务数据对象', ['data']),
                createOption('辅助信息 (meta)', 'event:meta', '坐标、模型节点等辅助信息', ['meta']),
                createOption('当前对象 (target)', 'event:target', '当前命中的三维内部对象', ['target']),
                createOption('三维组件 (component)', 'event:component', '触发事件的三维组件实例', ['component']),
                createOption('自定义 data.xxx', 'event:data.', '手动输入任意业务字段路径', ['custom', 'data']),
                createOption('自定义 meta.xxx', 'event:meta.', '手动输入任意辅助字段路径', ['custom', 'meta']),
                createOption('自定义 target.xxx', 'event:target.', '手动输入当前对象字段路径', ['custom', 'target']),
                createOption('自定义 component.xxx', 'event:component.', '手动输入三维组件字段路径', [
                    'custom',
                    'component'
                ])
            ]
        });
    }

    function generateComponentPropertyOptions(params: ComponentPropertyOptionsParams): TreeOption[] {
        const {
            currentComponentId,
            componentList,
            pageParams,
            variables,
            includeEventParams = true,
            includeComponentProps = true,
            includePageParams = true,
            includeVariables = true,
            includeStaticValue = true,
            eventParamMode = 'default'
        } = params;

        const options: TreeOption[] = [];

        if (includeEventParams) {
            if (eventParamMode === 'w3d') {
                appendW3DEventOptions(options, params);
            } else {
                appendDefaultEventOptions(options, params);
            }
        }

        if (includePageParams && Array.isArray(pageParams) && pageParams.length > 0) {
            const pageParamChildren: TreeOption[] = pageParams
                .filter((item) => item.key?.trim())
                .map((item) =>
                    createOption(item.label || item.key, `pageParam:${item.key}`, `页面参数: ${item.key}`, [
                        item.key,
                        item.label || ''
                    ])
                );

            if (pageParamChildren.length > 0) {
                options.push({
                    label: '页面参数',
                    value: '_group_page_param',
                    disabled: true,
                    children: pageParamChildren
                });
            }
        }

        if (includeVariables && Array.isArray(variables) && variables.length > 0) {
            const variableChildren: TreeOption[] = variables
                .filter((item) => item?.ref?.name?.trim())
                .map((item) =>
                    createOption(
                        item.ref.name,
                        `variable:${item.ref.name}`,
                        item.description || `页面变量: ${item.ref.name}`,
                        [item.ref.name, item.description || '', item.type]
                    )
                );

            if (variableChildren.length > 0) {
                options.push({
                    label: '变量',
                    value: '_group_variable',
                    disabled: true,
                    children: variableChildren
                });
            }
        }

        if (includeComponentProps) {
            const currentValueChildren: TreeOption[] = [];
            const componentChildren: TreeOption[] = [];

            componentList.forEach((component) => {
                const title = component.chartConfig?.title || component.id;
                const children = generateComponentPropertyChildren(component, component.id);
                const isCurrent = component.id === currentComponentId;
                const exposedProperties: ExposedProperty[] = component?.chartConfig?.exposedProperties || [];
                const currentValueProps = exposedProperties.filter(isCurrentValueProperty);

                if (children.length > 0) {
                    componentChildren.push({
                        label: isCurrent ? `${title} (当前)` : title,
                        value: `_group_comp_${component.id}`,
                        description: `从组件 ${title} 读取属性`,
                        disabled: true,
                        children
                    });
                }

                if (currentValueProps.length > 0) {
                    currentValueChildren.push({
                        label: isCurrent ? `${title} (当前)` : title,
                        value: `_group_comp_current_${component.id}`,
                        description: `优先读取组件 ${title} 的当前交互值`,
                        disabled: true,
                        children: currentValueProps.map((prop) =>
                            createOption(
                                prop.label,
                                `component:${component.id}:${prop.path}`,
                                prop.description || `读取组件 ${title} 的当前值`,
                                [title, prop.label, prop.path, '当前值']
                            )
                        )
                    });
                }
            });

            if (currentValueChildren.length > 0) {
                options.push({
                    label: '组件当前值',
                    value: '_group_component_current_values',
                    disabled: true,
                    children: currentValueChildren
                });
            }

            if (componentChildren.length > 0) {
                options.push({
                    label: '组件属性',
                    value: '_group_component',
                    disabled: true,
                    children: componentChildren
                });
            }
        }

        if (includeStaticValue) {
            options.push(
                createOption('静态值（直接输入）', 'static:', '不读取事件或组件，直接使用手动输入值', [
                    'static',
                    '常量'
                ])
            );
        }

        return options;
    }
    return { generateComponentPropertyOptions };
}
