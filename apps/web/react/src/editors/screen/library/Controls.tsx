import { History } from 'lucide-react';
import { IconButton } from '@w3d/ui';
import { type LibraryCollection, type LibraryItem, describeLibraryItem, libraryItemKey } from './catalog';

export function LibraryCollectionControls({ collection, setCollection }: { collection: LibraryCollection; setCollection: (value: LibraryCollection) => void }) {
    return <IconButton label="最近使用" size="sm" aria-pressed={collection === 'recent'} onClick={() => setCollection(collection === 'recent' ? 'all' : 'recent')}><History size={14} /></IconButton>;
}
const searchText = new WeakMap<LibraryItem, string>();
export function filterLibraryItems<T extends LibraryItem>(items: T[], query: string, filter?: { collection: LibraryCollection; recent: string[] }): T[] {
    const keyword = query.trim().toLocaleLowerCase();
    const rows = items.filter(item => {
        const key = libraryItemKey(item);
        if (filter?.collection === 'recent' && !filter.recent.includes(key)) return false;
        if (!keyword) return true;
        if (!searchText.has(item)) searchText.set(item, describeLibraryItem(item).searchText);
        return searchText.get(item)!.includes(keyword);
    });
    return filter?.collection === 'recent' ? rows.sort((left, right) => filter.recent.indexOf(libraryItemKey(left)) - filter.recent.indexOf(libraryItemKey(right))) : rows;
}
