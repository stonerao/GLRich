export function stableCombinationJson(value: unknown): string {
    if (Array.isArray(value)) return '[' + value.map(stableCombinationJson).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => JSON.stringify(key) + ':' + stableCombinationJson(child)).join(',') + '}';
    return JSON.stringify(value) ?? 'undefined';
}
