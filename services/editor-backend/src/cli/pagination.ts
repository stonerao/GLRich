export type Pagination = { cursor?: string; limit: number };

export function paginate<T>(entries: T[], { cursor, limit }: Pagination, key: (entry: T) => string) {
  const sorted = [...entries].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const remaining = cursor === undefined ? sorted : sorted.filter((entry) => key(entry) > cursor);
  const items = remaining.slice(0, limit);
  return { items, nextCursor: remaining.length > limit ? key(items[items.length - 1]) : null };
}
