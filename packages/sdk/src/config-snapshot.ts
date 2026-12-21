/** 普通配置的确定性快照；特殊运行时对象由宿主修订号表达。 */
export function snapshotConfig(value: unknown): string {
    const ancestors = new Set<object>();
    const encode = (item: unknown): unknown => {
        if (item === undefined) return ['undefined'];
        if (item === null || typeof item === 'string' || typeof item === 'boolean') return item;
        if (typeof item === 'number' && Number.isFinite(item)) return ['number', Object.is(item, -0) ? '-0' : String(item)];
        if (typeof item !== 'object' || item === null) throw new Error('配置含特殊值，请提供 getConfigRevision');
        const prototype = Object.getPrototypeOf(item);
        if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) {
            throw new Error('配置含特殊对象，请提供 getConfigRevision');
        }
        if (ancestors.has(item)) throw new Error('配置含循环引用，请提供 getConfigRevision');
        ancestors.add(item);
        const keys = Reflect.ownKeys(item);
        if (keys.some((key) => typeof key !== 'string')) throw new Error('配置含 Symbol 字段，请提供 getConfigRevision');
        const fields = (keys as string[]).sort().map((key) => {
            const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
            if (!('value' in descriptor)) throw new Error('配置含访问器，请提供 getConfigRevision');
            return [key, encode(descriptor.value)];
        });
        ancestors.delete(item);
        return [Array.isArray(item) ? 'array' : 'object', fields];
    };
    return JSON.stringify(encode(value));
}
