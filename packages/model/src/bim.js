const normalizeString = (value, fallback = '') => {
    if (value === null || value === undefined) {
        return fallback;
    }

    return String(value).trim();
};

const normalizeStringArray = (value) => {
    if (!Array.isArray(value)) {
        return [];
    }

    return value
        .map((item) => normalizeString(item))
        .filter(Boolean);
};

const normalizeObject = (value) => {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
};

const normalizeBindingMeta = (value = {}) => {
    const source = normalizeObject(value);
    return {
        variableName: normalizeString(source.variableName),
        propertyKey: normalizeString(source.propertyKey),
        alarmRuleIds: normalizeStringArray(source.alarmRuleIds)
    };
};

const mergeStringValue = (baseValue, incomingValue) => {
    const normalizedIncoming = normalizeString(incomingValue);
    return normalizedIncoming || normalizeString(baseValue);
};

const mergeUniqueStringArray = (baseValue, incomingValue) => {
    return [...new Set([...normalizeStringArray(baseValue), ...normalizeStringArray(incomingValue)])];
};

const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

const mergeDeepObject = (baseValue = {}, incomingValue = {}) => {
    if (!isPlainObject(baseValue) && !isPlainObject(incomingValue)) {
        return normalizeObject(incomingValue);
    }

    const base = normalizeObject(baseValue);
    const incoming = normalizeObject(incomingValue);
    const next = { ...base };

    Object.entries(incoming).forEach(([key, value]) => {
        if (isPlainObject(value) && isPlainObject(base[key])) {
            next[key] = mergeDeepObject(base[key], value);
            return;
        }
        next[key] = value;
    });

    return next;
};

const mergeElementBinding = (baseBinding = {}, incomingBinding = {}) => {
    const base = normalizeBindingMeta(baseBinding);
    const incoming = normalizeBindingMeta(incomingBinding);

    return {
        variableName: mergeStringValue(base.variableName, incoming.variableName),
        propertyKey: mergeStringValue(base.propertyKey, incoming.propertyKey),
        alarmRuleIds: mergeUniqueStringArray(base.alarmRuleIds, incoming.alarmRuleIds)
    };
};

const mergeBimElementRecord = (baseElement = {}, incomingElement = {}) => {
    return normalizeBimElement({
        ...baseElement,
        ...incomingElement,
        elementId: mergeStringValue(baseElement.elementId, incomingElement.elementId),
        guid: mergeStringValue(baseElement.guid, incomingElement.guid),
        name: mergeStringValue(baseElement.name, incomingElement.name),
        category: mergeStringValue(baseElement.category, incomingElement.category),
        family: mergeStringValue(baseElement.family, incomingElement.family),
        level: mergeStringValue(baseElement.level, incomingElement.level),
        system: mergeStringValue(baseElement.system, incomingElement.system),
        meshNames: normalizeStringArray(incomingElement.meshNames).length > 0
            ? normalizeStringArray(incomingElement.meshNames)
            : normalizeStringArray(baseElement.meshNames),
        nodePath: mergeStringValue(baseElement.nodePath, incomingElement.nodePath),
        properties: mergeDeepObject(baseElement.properties, incomingElement.properties),
        relations: mergeDeepObject(baseElement.relations, incomingElement.relations),
        binding: mergeElementBinding(baseElement.binding, incomingElement.binding),
        runtimeStyle: {
            ...normalizeRuntimeStyleOverrides(baseElement.runtimeStyle),
            ...normalizeRuntimeStyleOverrides(incomingElement.runtimeStyle)
        }
    });
};

const areStringArraysEqual = (left = [], right = []) => {
    const normalizedLeft = normalizeStringArray(left);
    const normalizedRight = normalizeStringArray(right);
    if (normalizedLeft.length !== normalizedRight.length) {
        return false;
    }

    return normalizedLeft.every((item, index) => item === normalizedRight[index]);
};

const collectDiffPaths = (baseValue, incomingValue, prefix = '', collector = []) => {
    const baseIsObject = isPlainObject(baseValue);
    const incomingIsObject = isPlainObject(incomingValue);

    if (baseIsObject || incomingIsObject) {
        const keys = [...new Set([...Object.keys(normalizeObject(baseValue)), ...Object.keys(normalizeObject(incomingValue))])];
        keys.forEach((key) => {
            collectDiffPaths(baseValue?.[key], incomingValue?.[key], prefix ? `${prefix}.${key}` : key, collector);
        });
        return collector;
    }

    if (JSON.stringify(baseValue ?? null) !== JSON.stringify(incomingValue ?? null)) {
        collector.push(prefix || 'value');
    }

    return collector;
};

const buildElementFieldDiffs = (baseElement = null, incomingElement = null) => {
    if (!baseElement || !incomingElement) {
        return [];
    }

    const changedFields = [];
    const pushChanged = (label, changed) => {
        if (changed) {
            changedFields.push(label);
        }
    };

    pushChanged('名称', normalizeString(baseElement.name) !== normalizeString(incomingElement.name));
    pushChanged('分类', normalizeString(baseElement.category) !== normalizeString(incomingElement.category));
    pushChanged('族', normalizeString(baseElement.family) !== normalizeString(incomingElement.family));
    pushChanged('楼层', normalizeString(baseElement.level) !== normalizeString(incomingElement.level));
    pushChanged('系统', normalizeString(baseElement.system) !== normalizeString(incomingElement.system));
    pushChanged('节点路径', normalizeString(baseElement.nodePath) !== normalizeString(incomingElement.nodePath));
    pushChanged('Mesh', !areStringArraysEqual(baseElement.meshNames, incomingElement.meshNames));
    pushChanged('变量绑定', normalizeString(baseElement.binding?.variableName) !== normalizeString(incomingElement.binding?.variableName));
    pushChanged('属性映射', normalizeString(baseElement.binding?.propertyKey) !== normalizeString(incomingElement.binding?.propertyKey));
    pushChanged('告警绑定', !areStringArraysEqual(baseElement.binding?.alarmRuleIds, incomingElement.binding?.alarmRuleIds));

    const propertyDiffs = collectDiffPaths(baseElement.properties, incomingElement.properties);
    if (propertyDiffs.length > 0) {
        changedFields.push(`属性(${propertyDiffs.slice(0, 4).join('、')}${propertyDiffs.length > 4 ? '...' : ''})`);
    }

    const relationDiffs = collectDiffPaths(baseElement.relations, incomingElement.relations);
    if (relationDiffs.length > 0) {
        changedFields.push(`关系(${relationDiffs.slice(0, 3).join('、')}${relationDiffs.length > 3 ? '...' : ''})`);
    }

    const runtimeDiffs = collectDiffPaths(baseElement.runtimeStyle, incomingElement.runtimeStyle);
    if (runtimeDiffs.length > 0) {
        changedFields.push(`样式(${runtimeDiffs.slice(0, 3).join('、')}${runtimeDiffs.length > 3 ? '...' : ''})`);
    }

    return changedFields;
};

const findElementIndexByLocator = (elements = [], targetElement = {}) => {
    const incomingNodePath = normalizeString(targetElement.nodePath).toLowerCase();
    const incomingMeshNames = new Set(normalizeStringArray(targetElement.meshNames).map((item) => item.toLowerCase()));

    return elements.findIndex((element) => {
        const elementNodePath = normalizeString(element.nodePath).toLowerCase();
        if (incomingNodePath && elementNodePath && (incomingNodePath === elementNodePath || incomingNodePath.includes(elementNodePath) || elementNodePath.includes(incomingNodePath))) {
            return true;
        }

        if (incomingMeshNames.size === 0) {
            return false;
        }

        return normalizeStringArray(element.meshNames).some((meshName) => incomingMeshNames.has(meshName.toLowerCase()));
    });
};

export const DEFAULT_BIM_RUNTIME_STYLE = {
    idleColor: '#64748b',
    activeColor: '#10b981',
    infoColor: '#3b82f6',
    warningColor: '#f59e0b',
    majorColor: '#f97316',
    criticalColor: '#ef4444',
    activeEmissiveIntensity: 0.18,
    infoEmissiveIntensity: 0.4,
    warningEmissiveIntensity: 0.4,
    majorEmissiveIntensity: 0.55,
    criticalEmissiveIntensity: 0.7
};

export const BIM_RUNTIME_STYLE_PRESETS = [
    {
        key: 'default',
        label: '标准联动',
        style: { ...DEFAULT_BIM_RUNTIME_STYLE }
    },
    {
        key: 'online-offline',
        label: '设备在线 / 离线',
        style: {
            idleColor: '#475569',
            activeColor: '#22c55e',
            infoColor: '#38bdf8',
            warningColor: '#f59e0b',
            majorColor: '#f97316',
            criticalColor: '#ef4444',
            activeEmissiveIntensity: 0.24,
            infoEmissiveIntensity: 0.32,
            warningEmissiveIntensity: 0.42,
            majorEmissiveIntensity: 0.58,
            criticalEmissiveIntensity: 0.72
        }
    },
    {
        key: 'alarm-focus',
        label: '告警聚焦',
        style: {
            idleColor: '#6b7280',
            activeColor: '#2563eb',
            infoColor: '#0ea5e9',
            warningColor: '#facc15',
            majorColor: '#fb923c',
            criticalColor: '#dc2626',
            activeEmissiveIntensity: 0.16,
            infoEmissiveIntensity: 0.4,
            warningEmissiveIntensity: 0.55,
            majorEmissiveIntensity: 0.72,
            criticalEmissiveIntensity: 0.88
        }
    },
    {
        key: 'energy-heatmap',
        label: '能耗热力',
        style: {
            idleColor: '#0f172a',
            activeColor: '#22c55e',
            infoColor: '#facc15',
            warningColor: '#fb923c',
            majorColor: '#f97316',
            criticalColor: '#dc2626',
            activeEmissiveIntensity: 0.22,
            infoEmissiveIntensity: 0.38,
            warningEmissiveIntensity: 0.52,
            majorEmissiveIntensity: 0.68,
            criticalEmissiveIntensity: 0.82
        }
    }
];

export const normalizeRuntimeStyle = (value = {}) => {
    const source = normalizeObject(value);
    return {
        idleColor: normalizeString(source.idleColor || DEFAULT_BIM_RUNTIME_STYLE.idleColor),
        activeColor: normalizeString(source.activeColor || DEFAULT_BIM_RUNTIME_STYLE.activeColor),
        infoColor: normalizeString(source.infoColor || DEFAULT_BIM_RUNTIME_STYLE.infoColor),
        warningColor: normalizeString(source.warningColor || DEFAULT_BIM_RUNTIME_STYLE.warningColor),
        majorColor: normalizeString(source.majorColor || DEFAULT_BIM_RUNTIME_STYLE.majorColor),
        criticalColor: normalizeString(source.criticalColor || DEFAULT_BIM_RUNTIME_STYLE.criticalColor),
        activeEmissiveIntensity: Number.isFinite(Number(source.activeEmissiveIntensity)) ? Number(source.activeEmissiveIntensity) : DEFAULT_BIM_RUNTIME_STYLE.activeEmissiveIntensity,
        infoEmissiveIntensity: Number.isFinite(Number(source.infoEmissiveIntensity)) ? Number(source.infoEmissiveIntensity) : DEFAULT_BIM_RUNTIME_STYLE.infoEmissiveIntensity,
        warningEmissiveIntensity: Number.isFinite(Number(source.warningEmissiveIntensity)) ? Number(source.warningEmissiveIntensity) : DEFAULT_BIM_RUNTIME_STYLE.warningEmissiveIntensity,
        majorEmissiveIntensity: Number.isFinite(Number(source.majorEmissiveIntensity)) ? Number(source.majorEmissiveIntensity) : DEFAULT_BIM_RUNTIME_STYLE.majorEmissiveIntensity,
        criticalEmissiveIntensity: Number.isFinite(Number(source.criticalEmissiveIntensity)) ? Number(source.criticalEmissiveIntensity) : DEFAULT_BIM_RUNTIME_STYLE.criticalEmissiveIntensity
    };
};

export const normalizeRuntimeStyleOverrides = (value = {}) => {
    const source = normalizeObject(value);
    const next = {};

    Object.keys(DEFAULT_BIM_RUNTIME_STYLE).forEach((key) => {
        if (source[key] === undefined || source[key] === null || source[key] === '') {
            return;
        }
        if (key.toLowerCase().includes('intensity')) {
            const numeric = Number(source[key]);
            if (Number.isFinite(numeric)) {
                next[key] = numeric;
            }
            return;
        }
        next[key] = normalizeString(source[key]);
    });

    return next;
};

export const normalizeBimElement = (element = {}, index = 0) => {
    const properties = normalizeObject(element.properties);
    const relations = normalizeObject(element.relations);
    const meshNames = normalizeStringArray(element.meshNames || element.meshes);

    return {
        elementId: normalizeString(element.elementId || element.id || element.guid || `element_${index + 1}`),
        guid: normalizeString(element.guid),
        name: normalizeString(element.name || element.label || `构件 ${index + 1}`),
        category: normalizeString(element.category || element.type),
        family: normalizeString(element.family),
        level: normalizeString(element.level || element.floor),
        system: normalizeString(element.system || element.discipline),
        meshNames,
        nodePath: normalizeString(element.nodePath || element.path),
        properties,
        relations,
        binding: normalizeBindingMeta(element.binding),
        runtimeStyle: normalizeRuntimeStyleOverrides(element.runtimeStyle)
    };
};

export const normalizeBimBinding = (binding = {}) => {
    const source = normalizeObject(binding);
    const rawElements = Array.isArray(source)
        ? source
        : (Array.isArray(source.elements) ? source.elements : []);

    return {
        sourceName: normalizeString(source.sourceName || source.fileName || source.name),
        sourceType: normalizeString(source.sourceType || 'local-json'),
        importedAt: Number(source.importedAt) || null,
        runtimeStyleDefaults: normalizeRuntimeStyle(source.runtimeStyleDefaults),
        elements: rawElements.map((item, index) => normalizeBimElement(item, index))
    };
};

export const validateBimBinding = (binding = {}, availableMeshNames = []) => {
    const normalizedBinding = normalizeBimBinding(binding);
    const meshNameSet = new Set(normalizeStringArray(availableMeshNames).map((item) => item.toLowerCase()));
    const elementIdCount = new Map();
    const meshUsage = new Map();
    const elementsWithoutLocator = [];

    normalizedBinding.elements.forEach((element) => {
        const elementId = normalizeString(element.elementId);
        elementIdCount.set(elementId, (elementIdCount.get(elementId) || 0) + 1);

        if (element.meshNames.length === 0 && !element.nodePath) {
            elementsWithoutLocator.push(element.elementId);
        }

        element.meshNames.forEach((meshName) => {
            const key = meshName.toLowerCase();
            const usage = meshUsage.get(key) || [];
            usage.push(element.elementId);
            meshUsage.set(key, usage);
        });
    });

    const duplicateElementIds = Array.from(elementIdCount.entries())
        .filter(([, count]) => count > 1)
        .map(([elementId]) => elementId);

    const duplicateMeshRefs = Array.from(meshUsage.entries())
        .filter(([, elementIds]) => elementIds.length > 1)
        .map(([meshName, elementIds]) => ({ meshName, elementIds }));

    const missingMeshRefs = meshNameSet.size === 0
        ? []
        : Array.from(meshUsage.keys())
            .filter((meshName) => !meshNameSet.has(meshName))
            .map((meshName) => ({
                meshName,
                elementIds: meshUsage.get(meshName) || []
            }));

    return {
        duplicateElementIds,
        duplicateMeshRefs,
        missingMeshRefs,
        elementsWithoutLocator,
        stats: {
            elementCount: normalizedBinding.elements.length,
            meshRefCount: Array.from(meshUsage.keys()).length,
            modelMeshCount: meshNameSet.size
        },
        hasErrors: duplicateElementIds.length > 0,
        hasWarnings: duplicateMeshRefs.length > 0 || missingMeshRefs.length > 0 || elementsWithoutLocator.length > 0
    };
};

export const parseBimMetadataText = (text) => {
    const parsed = JSON.parse(text);
    return normalizeBimBinding(parsed);
};

export const mergeBimBindings = (baseBinding = {}, incomingBinding = {}, mode = 'replace') => {
    const base = normalizeBimBinding(baseBinding);
    const incoming = normalizeBimBinding(incomingBinding);

    if (mode === 'replace') {
        const incomingById = new Map(incoming.elements.map((element) => [normalizeString(element.elementId).toLowerCase(), element]));
        const baseById = new Map(base.elements.map((element) => [normalizeString(element.elementId).toLowerCase(), element]));
        const details = incoming.elements.map((element) => {
            const matchedBase = baseById.get(normalizeString(element.elementId).toLowerCase()) || null;
            const changedFields = buildElementFieldDiffs(matchedBase, element);
            return {
                action: matchedBase ? (changedFields.length > 0 ? 'updated' : 'unchanged') : 'added',
                elementId: element.elementId,
                name: element.name,
                targetElementId: matchedBase?.elementId || '',
                changedFields
            };
        });

        base.elements.forEach((element) => {
            if (!incomingById.has(normalizeString(element.elementId).toLowerCase())) {
                details.push({
                    action: 'removed',
                    elementId: element.elementId,
                    name: element.name,
                    targetElementId: '',
                    changedFields: ['构件将被替换移除']
                });
            }
        });

        return {
            binding: normalizeBimBinding({
                ...incoming,
                runtimeStyleDefaults: normalizeRuntimeStyle(incoming.runtimeStyleDefaults || base.runtimeStyleDefaults)
            }),
            summary: {
                mode,
                beforeCount: base.elements.length,
                afterCount: incoming.elements.length,
                addedCount: Math.max(incoming.elements.length - base.elements.length, 0),
                updatedCount: Math.min(base.elements.length, incoming.elements.length),
                keptCount: 0,
                removedCount: Math.max(base.elements.length - incoming.elements.length, 0)
            },
            details
        };
    }

    const nextElements = [...base.elements];
    let addedCount = 0;
    let updatedCount = 0;
    const details = [];

    incoming.elements.forEach((incomingElement) => {
        let matchIndex = -1;
        if (mode === 'merge-element-id') {
            const targetId = normalizeString(incomingElement.elementId).toLowerCase();
            matchIndex = nextElements.findIndex((element) => normalizeString(element.elementId).toLowerCase() === targetId);
        } else if (mode === 'merge-locator') {
            matchIndex = findElementIndexByLocator(nextElements, incomingElement);
        }

        if (matchIndex >= 0) {
            const mergedElement = mergeBimElementRecord(nextElements[matchIndex], incomingElement);
            const changedFields = buildElementFieldDiffs(nextElements[matchIndex], mergedElement);
            details.push({
                action: changedFields.length > 0 ? 'updated' : 'unchanged',
                elementId: incomingElement.elementId,
                name: incomingElement.name || mergedElement.name,
                targetElementId: nextElements[matchIndex]?.elementId || '',
                changedFields
            });
            nextElements.splice(matchIndex, 1, mergedElement);
            updatedCount += 1;
            return;
        }

        const normalizedIncoming = normalizeBimElement(incomingElement, nextElements.length);
        details.push({
            action: 'added',
            elementId: normalizedIncoming.elementId,
            name: normalizedIncoming.name,
            targetElementId: '',
            changedFields: ['新增构件']
        });
        nextElements.push(normalizedIncoming);
        addedCount += 1;
    });

    return {
        binding: normalizeBimBinding({
            ...base,
            ...incoming,
            runtimeStyleDefaults: normalizeRuntimeStyle(incoming.runtimeStyleDefaults || base.runtimeStyleDefaults),
            elements: nextElements
        }),
        summary: {
            mode,
            beforeCount: base.elements.length,
            afterCount: nextElements.length,
            addedCount,
            updatedCount,
            keptCount: Math.max(base.elements.length - updatedCount, 0),
            removedCount: 0
        },
        details
    };
};

export const resolveBimElement = (binding, identity = {}) => {
    const normalizedBinding = normalizeBimBinding(binding);
    const meshName = normalizeString(typeof identity === 'string' ? identity : identity.meshName).toLowerCase();
    const nodePath = normalizeString(typeof identity === 'object' ? identity.nodePath : '').toLowerCase();

    if (!meshName && !nodePath) {
        return null;
    }

    return normalizedBinding.elements.find((element) => {
        if (meshName && element.meshNames.some((item) => item.toLowerCase() === meshName)) {
            return true;
        }

        const elementNodePath = normalizeString(element.nodePath).toLowerCase();
        if (nodePath && elementNodePath && (elementNodePath === nodePath || nodePath.includes(elementNodePath) || elementNodePath.includes(nodePath))) {
            return true;
        }

        if (meshName && elementNodePath && elementNodePath.includes(meshName)) {
            return true;
        }

        return false;
    }) || null;
};

export const resolveBimElementByMesh = (binding, meshName = '') => {
    return resolveBimElement(binding, { meshName });
};

export const flattenBimProperties = (properties = {}, prefix = '') => {
    const source = normalizeObject(properties);
    const rows = [];

    Object.entries(source).forEach(([key, value]) => {
        const nextKey = prefix ? `${prefix}.${key}` : key;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            rows.push(...flattenBimProperties(value, nextKey));
            return;
        }

        rows.push({
            key: nextKey,
            value: Array.isArray(value) ? value.join(', ') : String(value ?? '')
        });
    });

    return rows;
};

export const getBimPropertyValue = (properties = {}, path = '') => {
    if (!path) {
        return undefined;
    }

    return String(path)
        .split('.')
        .filter(Boolean)
        .reduce((current, key) => {
            if (!current || typeof current !== 'object') {
                return undefined;
            }
            return current[key];
        }, normalizeObject(properties));
};

export const setBimPropertyValue = (properties = {}, path = '', value) => {
    const source = normalizeObject(properties);
    if (!path) {
        return source;
    }

    const keys = String(path).split('.').filter(Boolean);
    if (keys.length === 0) {
        return source;
    }

    const next = JSON.parse(JSON.stringify(source));
    let current = next;

    for (let index = 0; index < keys.length - 1; index += 1) {
        const key = keys[index];
        if (!current[key] || typeof current[key] !== 'object' || Array.isArray(current[key])) {
            current[key] = {};
        }
        current = current[key];
    }

    current[keys[keys.length - 1]] = value;
    return next;
};
