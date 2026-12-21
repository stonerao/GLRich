import source from './definition.json' with { type: 'json' };
import type { ComponentCatalogDefinition } from './types.js';

export type * from './types.js';

// definition.json 在目录生成时按共享能力契约校验，浏览器只消费纯数据。
export const componentCatalog = source as ComponentCatalogDefinition;
const entriesByKey = new Map(componentCatalog.entries.map(entry => [entry.metadata.key, entry]));

export function findComponent(key: string) {
    return entriesByKey.get(key);
}

export function listComponents(options: { category?: string; query?: string; includeInternal?: boolean } = {}) {
    const query = (options.query || '').trim().toLocaleLowerCase();
    return componentCatalog.entries.filter(entry =>
        (options.includeInternal || entry.visibility === 'public') &&
        (!options.category || entry.metadata.package === options.category || entry.metadata.category === options.category) &&
        (!query || [entry.metadata.key, entry.metadata.title, entry.metadata.categoryName, ...(entry.metadata.aliases ?? [])]
            .some(value => value.toLocaleLowerCase().includes(query))));
}
