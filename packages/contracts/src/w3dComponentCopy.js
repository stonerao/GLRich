const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

/**
 * @param {string} base
 * @param {{ id: string, name: string }[]} components
 * @param {string} [exceptId]
 */
export function availableW3DComponentName(base, components, exceptId) {
    const names = new Set(components.filter(item => item.id !== exceptId).map(item => item.name));
    let name = base, index = 1;
    while (names.has(name)) name = base + index++;
    return name;
}

/**
 * @param {unknown} value
 * @param {unknown[]} sourceIds
 * @param {string} id
 * @param {Map<string, string>} [eventMap]
 * @param {string} [name]
 * @returns {Record<string, unknown>[]}
 */
export function remapW3DComponentEvents(value, sourceIds, id, eventMap = new Map(), name) {
    const aliases = new Set(sourceIds.filter(value => value !== undefined && value !== null).map(String).filter(Boolean));
    const isSelf = value => aliases.has(String(value ?? ''));
    const remap = value => isSelf(value) ? id : value;
    const blueprint = value => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value ?? null;
        if (!Array.isArray(value.nodes)) return value;
        return {
            ...value,
            ...(isSelf(value.componentId) ? { componentId: id, ...(name === undefined ? {} : { componentName: name }) } : {}),
            nodes: value.nodes.map(raw => {
                const node = record(raw);
                if (node.data !== record(node.data)) return raw;
                const data = { ...node.data };
                for (const key of ['componentId', 'targetComponentId']) if (Object.hasOwn(data, key)) data[key] = remap(data[key]);
                if (eventMap.has(String(data.eventId))) data.eventId = eventMap.get(String(data.eventId));
                if (Array.isArray(data.conditionInputs)) data.conditionInputs = data.conditionInputs.map(input => {
                    const entry = record(input);
                    return Object.hasOwn(entry, 'componentId') ? { ...entry, componentId: remap(entry.componentId) } : input;
                });
                return { ...node, data };
            }),
        };
    };
    return (Array.isArray(value) ? value : []).map(raw => {
        const event = record(raw);
        const method = record(event.methodCallConfig);
        return {
            ...event,
            ...(event.methodCallConfig ? { methodCallConfig: { ...method, targetComponentId: remap(method.targetComponentId || '') } } : {}),
            ...(event.blueprint ? { blueprint: blueprint(event.blueprint) } : {}),
            ...(eventMap.has(String(event.id)) ? { id: eventMap.get(String(event.id)) } : {}),
        };
    });
}

/**
 * @template {{ id: string, name: string, config: Record<string, unknown>, events?: unknown }} T
 * @param {T} source
 * @param {string} name
 * @returns {T}
 */
export function copyW3DComponent(source, name) {
    const copy = structuredClone(source), id = crypto.randomUUID(), now = Date.now();
    const events = Array.isArray(copy.events) ? copy.events.map(record) : [];
    const eventIds = events.map(() => 'event_' + crypto.randomUUID());
    const eventMap = new Map();
    for (const [index, event] of events.entries()) if (event.id != null && String(event.id)) eventMap.set(String(event.id), eventIds[index]);
    // 只重映射协议声明的自身和事件引用，脚本正文与外部引用原样保留。
    const copiedEvents = remapW3DComponentEvents(events, [source.id, source.config.id], id, eventMap, name).map((event, index) => ({
        ...event, id: eventIds[index], createdAt: now,
        enabled: event.enabled !== undefined ? event.enabled : true, handlerType: event.handlerType || 'code',
        methodCallConfig: event.methodCallConfig ? { ...record(event.methodCallConfig), parameters: record(event.methodCallConfig).parameters || [] } : null,
        blueprint: event.blueprint ?? null, blueprintTriggerNodeId: event.blueprintTriggerNodeId || '',
        targetFilter: event.targetFilter || null, description: event.description || '',
    }));
    return { ...copy, id, name, createdAt: now, config: { ...copy.config, name, id }, events: copiedEvents };
}
