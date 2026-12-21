import type { DataModel, ModelSource } from '../../../api/models';

type ModelSourceCategory = 'all' | 'database' | 'file' | 'api';

export function isModelSourceCompatible(source: ModelSource, type: DataModel['modelType']): boolean {
    return (source.sourceType === 'httpSource') === (type === 'API');
}

export function savedModelHref(id: string, readOnly = false): string {
    return '/glrich/datamanagement/model/' + encodeURIComponent(id) + (readOnly ? '?readonly=true' : '');
}

export function modelLibraryHref(category: ModelSourceCategory, sourceId?: string): string {
    const query = new URLSearchParams();
    if (category !== 'all') query.set('tab', category);
    if (sourceId) query.set('datasourceId', sourceId);
    const search = query.toString();
    return '/glrich/datamanagement' + (search ? '?' + search : '');
}
