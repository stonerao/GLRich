export interface PaginationItem {
    kind: 'page' | 'backward' | 'forward';
    value: number;
}

export function paginationItems(page: number, count: number): PaginationItem[] {
    if (count <= 0) return [];
    if (count <= 2) return Array.from({ length: count }, (_, index) => ({ kind: 'page', value: index + 1 }));

    const start = Math.max(Math.min(page - 1, count - 4), 3);
    const end = Math.min(Math.max(page + 1, 5), count - 2);
    const items: PaginationItem[] = [{ kind: 'page', value: 1 }];
    items.push(start > 3 ? { kind: 'backward', value: start - 1 } : { kind: 'page', value: 2 });
    for (let value = start; value <= end; value++) items.push({ kind: 'page', value });
    if (end < count - 2) items.push({ kind: 'forward', value: end + 1 });
    else if (end === count - 2 && items[items.length - 1].value !== count - 1) items.push({ kind: 'page', value: count - 1 });
    if (items[items.length - 1].value !== count) items.push({ kind: 'page', value: count });
    return items;
}
