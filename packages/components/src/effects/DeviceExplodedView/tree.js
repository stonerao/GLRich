/** @typedef {{ name?: string, type?: string, userData?: Record<string, unknown>, children?: DeviceNodeObject[] }} DeviceNodeObject */
/** @typedef {{ key: string, label: string, depth: number, object: DeviceNodeObject, children: DeviceTreeNode[] }} DeviceTreeNode */

const getNodeLabel = (object, index) => {
    const name = String(object?.name || '').trim();
    if (name) return name;
    return `${object?.type || 'Node'}_${index}`;
};

const isPerformanceBatchMesh = (object) => {
    return object?.userData?.__w3dPerformanceBatchMesh === true
        || String(object?.name || '').startsWith('__w3d_batched_');
};

/** @param {DeviceNodeObject[]} roots @returns {DeviceTreeNode[]} */
export const buildDeviceNodeTree = (roots = []) => {
    /** @param {DeviceNodeObject} object @param {number[]} pathParts @returns {DeviceTreeNode | null} */
    const walk = (object, pathParts = [], depth = 1) => {
        if (!object || isPerformanceBatchMesh(object)) return null;
        const children = Array.isArray(object?.children)
            ? object.children.filter((child) => !isPerformanceBatchMesh(child))
            : [];
        return {
            key: pathParts.join('/'),
            label: getNodeLabel(object, pathParts[pathParts.length - 1] ?? 0),
            depth,
            object,
            children: children.map((child, index) => walk(child, [...pathParts, index], depth + 1)).filter((node) => node !== null)
        };
    };
    return roots.map((root, index) => walk(root, [index], 1)).filter((node) => node !== null);
};

/** @param {DeviceTreeNode[]} nodes @param {DeviceTreeNode[]} target @returns {DeviceTreeNode[]} */
export const flattenDeviceNodeTree = (nodes = [], target = []) => {
    nodes.forEach((node) => {
        target.push(node);
        flattenDeviceNodeTree(node.children, target);
    });
    return target;
};

/** @param {string[]} keys */
export const dedupeDeviceNodeKeys = (keys = []) => {
    const sorted = [...new Set(keys.map((item) => String(item || '').trim()).filter(Boolean))]
        .sort((a, b) => a.length - b.length);
    return sorted.filter((key, index) => !sorted.slice(0, index).some((ancestor) => key.startsWith(`${ancestor}/`)));
};
