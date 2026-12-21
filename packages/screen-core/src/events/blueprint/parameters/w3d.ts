import type { TriggerParamDefinition } from './interact.js';
type FieldType = TriggerParamDefinition['type'];

export interface W3DEventTreeOption {
    [key: string]: unknown;
    label: string;
    value: string;
    type?: FieldType;
    sample?: any;
    description?: string;
    keywords?: string[];
    disabled?: boolean;
    children?: W3DEventTreeOption[];
}

interface W3DFieldOption {
    key: string;
    label: string;
    type: FieldType;
    description?: string;
    sample?: any;
}

interface W3DEventFieldOptions {
    componentIds?: string[];
    componentTypes?: string[];
    customFieldMappings?: Array<{
        label?: string;
        outputPath?: string;
        sourcePath?: string;
        componentId?: string;
        type?: FieldType;
        sample?: any;
    }>;
    eventSample?: any;
}
export function createW3DFieldOptions(getW3DEventContractDefinitions: () => any[]) {
    const W3D_TRIGGER_PREFIX = 'w3d';

    const MAX_DEPTH = 4;

    const MAX_ARRAY_ITEMS = 3;

    const FIXED_W3D_FIELDS: W3DFieldOption[] = [
        { key: 'data', label: '业务数据', type: 'object', description: '三维对象携带的完整业务数据对象' },
        { key: 'data.id', label: '业务ID', type: 'string', description: '三维业务数据 ID' },
        { key: 'data.name', label: '名称', type: 'string', description: '三维业务数据名称' },
        { key: 'data.longitude', label: '经度', type: 'number', description: '三维业务数据经度' },
        { key: 'data.latitude', label: '纬度', type: 'number', description: '三维业务数据纬度' },
        { key: 'data.plateNo', label: '车牌号', type: 'string', description: '车辆业务数据车牌号' },
        { key: 'data.driverName', label: '驾驶员', type: 'string', description: '车辆业务数据驾驶员' },
        { key: 'meta', label: '辅助信息', type: 'object', description: '三维命中对象的辅助信息' },
        { key: 'meta.targetName', label: '目标名称', type: 'string', description: '三维命中对象名称' },
        { key: 'meta.meshName', label: 'Mesh 名称', type: 'string', description: '三维 Mesh 名称' },
        { key: 'meta.nodePath', label: '模型节点路径', type: 'string', description: '三维模型节点路径' },
        { key: 'meta.point', label: '三维坐标', type: 'object', description: '三维点击点坐标对象' },
        { key: 'meta.point.x', label: 'X 坐标', type: 'number', description: '三维点击点 X 坐标' },
        { key: 'meta.point.y', label: 'Y 坐标', type: 'number', description: '三维点击点 Y 坐标' },
        { key: 'meta.point.z', label: 'Z 坐标', type: 'number', description: '三维点击点 Z 坐标' },
        { key: 'meta.longitude', label: '辅助经度', type: 'number', description: '三维辅助经度' },
        { key: 'meta.latitude', label: '辅助纬度', type: 'number', description: '三维辅助纬度' },
        { key: 'target', label: '当前对象', type: 'object', description: '当前命中的三维内部对象' },
        { key: 'target.id', label: '对象ID', type: 'string', description: '当前命中对象 ID' },
        { key: 'target.type', label: '对象类型', type: 'string', description: '当前命中对象类型' },
        { key: 'target.name', label: '对象名称', type: 'string', description: '当前命中对象名称' },
        { key: 'target.path', label: '对象路径', type: 'string', description: '模型节点或业务对象路径' },
        { key: 'target.uuid', label: '对象 UUID', type: 'string', description: '当前命中对象 UUID' },
        { key: 'target.meshName', label: '对象 Mesh 名称', type: 'string', description: '当前命中对象 Mesh 名称' },
        { key: 'component', label: '三维组件', type: 'object', description: '触发事件的三维组件实例' },
        { key: 'component.id', label: '三维组件ID', type: 'string', description: '触发事件的三维组件 ID' },
        { key: 'component.type', label: '三维组件类型', type: 'string', description: '触发事件的三维组件类型' },
        { key: 'component.name', label: '三维组件名称', type: 'string', description: '触发事件的三维组件名称' },
        { key: 'componentId', label: '三维组件ID', type: 'string', description: '三维内部组件 ID' },
        { key: 'componentName', label: '三维组件名称', type: 'string', description: '三维内部组件名称' },
        { key: 'componentType', label: '三维组件类型', type: 'string', description: '三维内部组件类型' }
    ];

    const LABEL_MAP: Record<string, string> = {
        id: 'ID',
        name: '名称',
        title: '标题',
        type: '类型',
        value: '值',
        status: '状态',
        longitude: '经度',
        lng: '经度',
        lon: '经度',
        latitude: '纬度',
        lat: '纬度',
        x: 'X 坐标',
        y: 'Y 坐标',
        z: 'Z 坐标',
        plateNo: '车牌号',
        licensePlate: '车牌号',
        driverName: '驾驶员',
        driverPhone: '驾驶员电话',
        phone: '电话',
        speed: '速度',
        direction: '方向',
        nodePath: '模型节点路径',
        meshName: 'Mesh 名称',
        targetName: '目标名称',
        videoUrl: '视频 URL',
        videoFormat: '视频格式',
        vendor: '厂商',
        position: '位置',
        component: '三维组件',
        target: '当前对象',
        path: '对象路径',
        uuid: '对象 UUID'
    };

    const isPlainObject = (value: any) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        const proto = Object.getPrototypeOf(value);
        return proto === Object.prototype || proto === null;
    };

    const inferType = (value: any): FieldType => {
        if (Array.isArray(value)) return 'array';
        if (value === null || value === undefined) return 'any';
        if (typeof value === 'number') return 'number';
        if (typeof value === 'boolean') return 'boolean';
        if (typeof value === 'object') return 'object';
        return 'string';
    };

    const humanizeKey = (key: string) => {
        const leaf =
            String(key || '')
                .split('.')
                .filter(Boolean)
                .pop() || key;
        if (LABEL_MAP[leaf]) return LABEL_MAP[leaf];
        return leaf
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .trim();
    };

    const createDescription = (key: string, prefix = '当前三维事件字段') => `${prefix}: ${key}`;

    const addField = (
        map: Map<string, W3DFieldOption>,
        key: string,
        value: any,
        descriptionPrefix = '当前三维事件字段',
        label?: string
    ) => {
        if (!key || map.has(key)) return;
        map.set(key, {
            key,
            label: label || humanizeKey(key),
            type: inferType(value),
            description: createDescription(key, descriptionPrefix),
            sample: value
        });
    };

    const walkObjectFields = (map: Map<string, W3DFieldOption>, prefix: string, value: any, depth = 0) => {
        if (!isPlainObject(value) || depth > MAX_DEPTH) return;

        Object.entries(value).forEach(([key, child]) => {
            if (!key || typeof child === 'function') return;
            const path = prefix ? `${prefix}.${key}` : key;
            addField(map, path, child);

            if (isPlainObject(child)) {
                walkObjectFields(map, path, child, depth + 1);
            } else if (Array.isArray(child)) {
                child.slice(0, MAX_ARRAY_ITEMS).forEach((item) => {
                    if (isPlainObject(item)) walkObjectFields(map, path, item, depth + 1);
                });
            }
        });
    };

    const getFirstPlainObject = (value: any): any | null => {
        if (isPlainObject(value)) return value;
        if (Array.isArray(value)) {
            return value.find((item) => isPlainObject(item)) || null;
        }
        return null;
    };

    const collectGeojsonSamples = (component: any): any[] => {
        const data = component?.config?.data;
        const features = Array.isArray(data?.features) ? data.features : [];
        return features
            .map((feature: any) => feature?.properties)
            .filter(isPlainObject)
            .slice(0, MAX_ARRAY_ITEMS);
    };

    const collectComponentSamples = (component: any): any[] => {
        const config = component?.config || {};
        const samples: any[] = [];

        if (component?.type === 'GeoJSONLoader') {
            samples.push(...collectGeojsonSamples(component));
        }

        [
            config.businessData,
            config.rawData,
            config.userData,
            getFirstPlainObject(config.points),
            getFirstPlainObject(config.devices),
            component?.type === 'GeoJSONLoader' ? null : getFirstPlainObject(config.data),
            getFirstPlainObject(config.markers),
            getFirstPlainObject(config.items),
            getFirstPlainObject(config.list)
        ].forEach((sample) => {
            if (isPlainObject(sample)) samples.push(sample);
        });

        return samples;
    };

    const getW3DProjectData = (component: any) =>
        component?.option?.projectData || component?.chartConfig?.option?.projectData || null;

    const isW3DTrigger = (trigger = '') => String(trigger || '').startsWith(W3D_TRIGGER_PREFIX);

    const getComponentIdentityValues = (component: any) =>
        [
            component?.id,
            component?.componentId,
            component?.name,
            component?.config?.id,
            component?.config?.componentId,
            component?.config?.name
        ]
            .map((item) => String(item || '').trim())
            .filter(Boolean);

    const matchesComponentFilter = (component: any, componentIds?: string[]) => {
        const selectedIds = (componentIds || []).map((item) => String(item || '').trim()).filter(Boolean);
        if (selectedIds.length === 0) return true;
        const identities = new Set(getComponentIdentityValues(component));
        return selectedIds.some((id) => identities.has(id));
    };

    const matchesComponentTypeFilter = (component: any, componentTypes?: string[]) => {
        const selectedTypes = (componentTypes || []).map((item) => String(item || '').trim()).filter(Boolean);
        if (selectedTypes.length === 0) return true;
        const type = String(component?.type || component?.config?.type || '').trim();
        return selectedTypes.includes(type);
    };

    const getComponentType = (component: any) => String(component?.type || component?.config?.type || '').trim();

    const addContractFields = (map: Map<string, W3DFieldOption>, componentTypes: string[] = []) => {
        const definitions =
            typeof getW3DEventContractDefinitions === 'function' ? getW3DEventContractDefinitions() : [];
        const selectedTypes = componentTypes.map((item) => String(item || '').trim()).filter(Boolean);
        const hasSelection = selectedTypes.length > 0;

        (Array.isArray(definitions) ? definitions : []).forEach((contract: any) => {
            const contractTypes = Array.isArray(contract?.componentTypes) ? contract.componentTypes : [];
            const isFallback = contractTypes.includes('*');
            const matched =
                !hasSelection || isFallback || contractTypes.some((type: string) => selectedTypes.includes(type));
            if (!matched) return;
            (Array.isArray(contract?.fields) ? contract.fields : []).forEach((field: any) => {
                if (!field?.key || map.has(field.key)) return;
                map.set(field.key, {
                    key: field.key,
                    label: field.label || humanizeKey(field.key),
                    type: field.type || inferType(field.sample),
                    description: field.description || createDescription(field.key),
                    sample: field.sample
                });
            });
        });
    };

    const addCustomMappingFields = (
        map: Map<string, W3DFieldOption>,
        mappings: W3DEventFieldOptions['customFieldMappings']
    ) => {
        (mappings || []).forEach((mapping) => {
            const key = String(mapping?.outputPath || mapping?.sourcePath || '')
                .trim()
                .replace(/^event[.:]/, '');
            if (!key || map.has(key)) return;
            map.set(key, {
                key,
                label: mapping?.label || humanizeKey(key),
                type: mapping?.type || inferType(mapping?.sample),
                description: `自定义输出字段: ${key}`,
                sample: mapping?.sample
            });
        });
    };

    const collectW3DFieldOptions = (w3dComponent: any, trigger = '', options: W3DEventFieldOptions = {}) => {
        const fieldMap = new Map<string, W3DFieldOption>();
        if (!isW3DTrigger(trigger)) return fieldMap;

        FIXED_W3D_FIELDS.forEach((field) => {
            fieldMap.set(field.key, field);
        });

        const projectData = getW3DProjectData(w3dComponent);
        const components = Array.isArray(projectData?.components) ? projectData.components : [];
        const selectedComponentTypes = options.componentTypes?.length
            ? options.componentTypes
            : components
                  .filter((component: any) => matchesComponentFilter(component, options.componentIds))
                  .map(getComponentType)
                  .filter(Boolean);
        addContractFields(fieldMap, selectedComponentTypes);

        components
            .filter((component: any) => matchesComponentFilter(component, options.componentIds))
            .filter((component: any) => matchesComponentTypeFilter(component, options.componentTypes))
            .forEach((component: any) => {
                collectComponentSamples(component).forEach((sample) => {
                    walkObjectFields(fieldMap, 'data', sample);
                });
            });

        const uiBuildingPoint = getFirstPlainObject(projectData?.ui?.buildingPoints);
        if (uiBuildingPoint) walkObjectFields(fieldMap, 'data', uiBuildingPoint);
        if (isPlainObject(options.eventSample)) {
            ['data', 'meta', 'target', 'component'].forEach((rootKey) => {
                if (isPlainObject(options.eventSample?.[rootKey])) {
                    addField(fieldMap, rootKey, options.eventSample[rootKey], '采样事件字段');
                    walkObjectFields(fieldMap, rootKey, options.eventSample[rootKey]);
                }
            });
        }
        addCustomMappingFields(fieldMap, options.customFieldMappings);

        return fieldMap;
    };

    const createTreeOption = (field: W3DFieldOption): W3DEventTreeOption => ({
        label: field.label || humanizeKey(field.key),
        value: `event:${field.key}`,
        type: field.type,
        sample: field.sample,
        description: field.description || createDescription(field.key),
        keywords: [field.key, field.label || '']
    });

    const createGroup = (label: string, value: string, description: string): W3DEventTreeOption => ({
        label,
        value,
        description,
        disabled: true,
        children: []
    });

    const ensurePathNode = (children: W3DEventTreeOption[], fieldMap: Map<string, W3DFieldOption>, path: string) => {
        const value = `event:${path}`;
        let option = children.find((item) => item.value === value);
        if (!option) {
            const field = fieldMap.get(path) || {
                key: path,
                label: humanizeKey(path),
                type: 'object' as FieldType,
                description: createDescription(path)
            };
            option = {
                ...createTreeOption(field),
                children: []
            };
            children.push(option);
        }
        return option;
    };

    const addFieldToGroup = (
        group: W3DEventTreeOption,
        fieldMap: Map<string, W3DFieldOption>,
        field: W3DFieldOption,
        rootKey: string
    ) => {
        const parts = field.key.split('.').filter(Boolean);
        if (parts[0] !== rootKey) return;

        if (parts.length === 1) {
            group.children?.unshift({
                ...createTreeOption({
                    ...field,
                    label: `完整${field.label}`
                })
            });
            return;
        }

        let children = group.children || [];
        let currentPath = rootKey;

        parts.slice(1).forEach((part, index, arr) => {
            currentPath = `${currentPath}.${part}`;
            const isLeaf = index === arr.length - 1;
            const node = ensurePathNode(children, fieldMap, currentPath);

            if (isLeaf) {
                Object.assign(node, createTreeOption(field));
                if (!node.children?.length && field.type !== 'object' && field.type !== 'array') {
                    delete node.children;
                }
                return;
            }

            if (!node.children) node.children = [];
            children = node.children;
        });
    };

    const sortTree = (items: W3DEventTreeOption[] = []) => {
        items.forEach((item) => {
            if (item.children?.length) sortTree(item.children);
        });
        items.sort((a, b) => {
            const aDepth = String(a.value || '').split('.').length;
            const bDepth = String(b.value || '').split('.').length;
            if (aDepth !== bDepth) return aDepth - bDepth;
            return String(a.label || '').localeCompare(String(b.label || ''), 'zh-CN');
        });
    };

    const getW3DEventTreeOptions = (
        w3dComponent: any,
        trigger = '',
        options: W3DEventFieldOptions = {}
    ): W3DEventTreeOption[] => {
        const fieldMap = collectW3DFieldOptions(w3dComponent, trigger, options);
        if (fieldMap.size === 0) return [];

        const dataGroup = createGroup(
            '三维业务数据 data',
            '_group_w3d_data',
            '业务对象 event.data，可继续展开选择子字段'
        );
        const metaGroup = createGroup('三维辅助信息 meta', '_group_w3d_meta', '坐标、模型节点、Mesh 等辅助信息');
        const targetGroup = createGroup(
            '当前对象 target',
            '_group_w3d_target',
            '当前命中的三维内部对象，例如模型节点、车辆、点位或区域'
        );
        const componentGroup = createGroup('三维组件信息 component', '_group_w3d_component', '触发事件的三维组件实例');

        Array.from(fieldMap.values()).forEach((field) => {
            if (field.key === 'data' || field.key.startsWith('data.')) {
                addFieldToGroup(dataGroup, fieldMap, field, 'data');
            } else if (field.key === 'meta' || field.key.startsWith('meta.')) {
                addFieldToGroup(metaGroup, fieldMap, field, 'meta');
            } else if (field.key === 'target' || field.key.startsWith('target.')) {
                addFieldToGroup(targetGroup, fieldMap, field, 'target');
            } else if (field.key === 'component' || field.key.startsWith('component.')) {
                addFieldToGroup(componentGroup, fieldMap, field, 'component');
            } else if (field.key.startsWith('component')) {
                componentGroup.children?.push(createTreeOption(field));
            }
        });

        [dataGroup, metaGroup, targetGroup, componentGroup].forEach((group) => sortTree(group.children || []));

        const customGroup = createGroup('自定义路径', '_group_w3d_custom', '字段未列出时可选择模板后手动补全路径');
        customGroup.children = [
            {
                label: '输入 data.xxx',
                value: 'event:data.',
                description: '手动输入任意业务字段路径，例如 data.vehicle.plateNo',
                keywords: ['data', 'custom', '自定义']
            },
            {
                label: '输入 meta.xxx',
                value: 'event:meta.',
                description: '手动输入任意辅助字段路径，例如 meta.point.x',
                keywords: ['meta', 'custom', '自定义']
            },
            {
                label: '输入 target.xxx',
                value: 'event:target.',
                description: '手动输入当前对象字段路径，例如 target.id',
                keywords: ['target', 'custom', '自定义']
            },
            {
                label: '输入 component.xxx',
                value: 'event:component.',
                description: '手动输入三维组件字段路径，例如 component.type',
                keywords: ['component', 'custom', '自定义']
            }
        ];

        return [dataGroup, metaGroup, targetGroup, componentGroup, customGroup].filter(
            (group) => group.children?.length
        );
    };

    const getW3DEventFieldDefinitions = (
        w3dComponent: any,
        trigger = '',
        options: W3DEventFieldOptions = {}
    ): TriggerParamDefinition[] => {
        const fieldMap = collectW3DFieldOptions(w3dComponent, trigger, options);
        return Array.from(fieldMap.values()).map((field) => ({
            key: field.key,
            label: `${field.label} (${field.key})`,
            type: field.type,
            description: field.description
        }));
    };
    return { getW3DEventFieldDefinitions, getW3DEventTreeOptions };
}
