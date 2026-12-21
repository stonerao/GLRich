/**
 * 解析事件参数路径
 * @param path 事件参数路径，如 'event.clientX' 或 'data.name'
 */
export function parseEventParamPath(path: string): { root: string; path: string; fullPath: string } {
    if (!path) {
        return { root: 'event', path: '', fullPath: 'event' };
    }

    const parts = path.split('.');

    if (parts.length === 1) {
        // 单个字段，如 'data'
        return {
            root: 'event',
            path: parts[0],
            fullPath: path
        };
    }

    // 多级路径，如 'event.clientX' 或 'data.name'
    // 如果第一部分是 'event'，则使用它作为 root
    if (parts[0] === 'event') {
        return {
            root: 'event',
            path: parts.slice(1).join('.'),
            fullPath: path
        };
    }

    // 否则，默认使用 event 作为 root
    return {
        root: 'event',
        path: path,
        fullPath: path
    };
}

/**
 * 解析组件属性路径
 * @param fullPath 完整路径，支持两种格式：
 *   - 冒号分隔: 'comp123:option.dataset'
 *   - 点号分隔: 'comp123.option.dataset'
 */
export function parseComponentPropertyPath(fullPath: string): {
    componentId: string;
    propertyPath: string;
    fullPath: string;
} {
    if (!fullPath) {
        throw new Error('组件属性路径不能为空');
    }

    // 优先使用冒号分隔符（新格式）
    const colonIndex = fullPath.indexOf(':');
    if (colonIndex !== -1) {
        return {
            componentId: fullPath.substring(0, colonIndex),
            propertyPath: fullPath.substring(colonIndex + 1),
            fullPath
        };
    }

    // 兼容旧格式：点号分隔
    const firstDotIndex = fullPath.indexOf('.');

    if (firstDotIndex === -1) {
        // 只有组件ID，没有属性路径
        return {
            componentId: fullPath,
            propertyPath: '',
            fullPath
        };
    }

    return {
        componentId: fullPath.substring(0, firstDotIndex),
        propertyPath: fullPath.substring(firstDotIndex + 1),
        fullPath
    };
}
