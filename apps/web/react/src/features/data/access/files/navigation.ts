import type { Location } from 'react-router-dom';
import { modelLibraryHref } from '../../models/source-navigation';

export function fileWorkspace(location: Pick<Location, 'pathname' | 'search'>, sourceId?: string): string {
    const query = new URLSearchParams(location.search);
    if (location.pathname.startsWith('/glrich/file-datasource/') || query.get('from') === 'datamanagement') {
        return modelLibraryHref('file', sourceId);
    }
    return '/glrich/dataaccess?' + new URLSearchParams({ sourceType: 'file', ...(sourceId ? { source: sourceId } : {}) });
}
