// 运行时标记不会进入数据序列化或保存的工程。
const canonicalModelDatasets = new WeakSet<object>();

export function markCanonicalModelDataset<T>(dataset: T): T {
    if (dataset !== null && typeof dataset === 'object') canonicalModelDatasets.add(dataset);
    return dataset;
}

export function isCanonicalModelDataset(dataset: unknown): boolean {
    return dataset !== null && typeof dataset === 'object' && canonicalModelDatasets.has(dataset);
}

export function modelFieldName(dataset: unknown, field: string, alias: string, has: (name: string) => boolean): string {
    if (isCanonicalModelDataset(dataset)) return field;
    return has(alias) ? alias : field;
}
