import { pageNavigationSearch } from '../controls/navigation/model';

export function isOverview(search: URLSearchParams) {
    return search.get('view') === 'overview';
}

export function overviewSearch(search: string) {
    const query = new URLSearchParams(search);
    query.delete('pageUid');
    query.delete('pageId');
    query.delete('page');
    query.set('view', 'overview');
    return '?' + query;
}

export function overviewPageSearch(search: string, pageUid: string) {
    const query = new URLSearchParams(search);
    query.delete('view');
    return pageNavigationSearch(query.toString(), pageUid);
}
