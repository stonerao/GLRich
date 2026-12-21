export type InsetsValue = number | readonly number[] | null | undefined;
export type Insets = [number, number, number, number];

export function normalizeInsets(value: InsetsValue): Insets {
    const values = typeof value === 'number' ? [value] : value ?? [];
    if (!values.length || values.length > 4) return [0, 0, 0, 0];
    const top = values[0], right = values[1] ?? top, bottom = values[2] ?? top, left = values[3] ?? right;
    return [top, right, bottom, left];
}

export function parseInsets(value: string): Insets {
    return normalizeInsets(value.split(',').map(part => {
        const number = parseFloat(part.trim());
        return Number.isNaN(number) ? 0 : number;
    }));
}
