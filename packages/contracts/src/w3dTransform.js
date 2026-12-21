/** @param {unknown} value @param {number[]} [fallback] @returns {number[]} */
export function vector3(value, fallback = [0, 0, 0]) {
    if (typeof value === 'string') {
        try { return vector3(JSON.parse(value), fallback); }
        catch { return vector3(value.trim().split(/[,\s，]+/).filter(Boolean), fallback); }
    }
    const object = value !== null && typeof value === 'object' ? value : {};
    return ['x', 'y', 'z'].map((key, index) => {
        const raw = Array.isArray(value) ? value[index] : object[key] ?? object[index];
        const numeric = Number(raw);
        return raw !== undefined && Number.isFinite(numeric) ? numeric : fallback[index];
    });
}

/** @param {unknown} value @param {unknown} [fallback] @returns {number | number[]} */
export function scaleValue(value, fallback = 1) {
    const base = typeof fallback === 'number' && fallback > 0 ? [fallback, fallback, fallback] : vector3(fallback, [1, 1, 1]).map(item => item > 0 ? item : 1);
    if (typeof value === 'string') {
        try { return scaleValue(JSON.parse(value), base); }
        catch { return scaleValue(value.trim().split(/[,\s，]+/).filter(Boolean), base); }
    }
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : typeof fallback === 'number' ? base[0] : base;
    return vector3(value, base).map((item, index) => item > 0 ? item : base[index]);
}
