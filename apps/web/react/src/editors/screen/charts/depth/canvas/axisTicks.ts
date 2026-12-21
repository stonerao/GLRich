export interface NiceTicksOptions {
    min: number;
    max: number;
    maxTicks?: number;
    step?: number;
    preferInteger?: boolean;
    extend?: boolean;
}
export interface NiceTicksResult {
    min: number;
    max: number;
    step: number;
    ticks: number[];
    precision: number;
}
const EPS = 1e-10;
const isFiniteNumber = (v: any): v is number => typeof v === 'number' && Number.isFinite(v);
const clampInt = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const almostEqual = (a: number, b: number, eps = EPS) => Math.abs(a - b) <= eps;
const normalizeZero = (v: number) => (Math.abs(v) < EPS ? 0 : v);
const roundTo = (v: number, precision: number) => {
    const p = clampInt(precision, 0, 12);
    const factor = Math.pow(10, p);
    return Math.round(v * factor) / factor;
};
export const countStepPrecision = (step: number) => {
    if (!isFiniteNumber(step) || step === 0)
        return 0;
    const s = step.toString().toLowerCase();
    if (s.includes('e-')) {
        const parts = s.split('e-');
        const n = parseInt(parts[1] || '0', 10);
        const decimals = parts[0].split('.')[1]?.length || 0;
        return Number.isFinite(n) ? clampInt(n + decimals, 0, 12) : 0;
    }
    const dot = s.indexOf('.');
    if (dot === -1)
        return 0;
    return clampInt(s.length - dot - 1, 0, 12);
};
const niceStep = (rawStep: number, preferInteger: boolean) => {
    if (!isFiniteNumber(rawStep) || rawStep <= 0)
        return 1;
    const exp = Math.floor(Math.log10(rawStep));
    const base = Math.pow(10, exp);
    const f = rawStep / base;
    let nf = 1;
    if (f <= 1)
        nf = 1;
    else if (f <= 2)
        nf = 2;
    else if (f <= 5)
        nf = 5;
    else
        nf = 10;
    let step = nf * base;
    if (preferInteger && step < 1)
        step = 1;
    return step;
};
const nextNiceStep = (step: number) => {
    if (!isFiniteNumber(step) || step <= 0)
        return 1;
    const exp = Math.floor(Math.log10(step));
    const base = Math.pow(10, exp);
    const f = step / base;
    const candidates = [1, 2, 5, 10];
    const idx = candidates.findIndex(v => almostEqual(v, f) || v > f);
    if (idx === -1)
        return 10 * base;
    const nextIdx = candidates[idx] === f ? idx + 1 : idx;
    if (nextIdx >= candidates.length)
        return 10 * base;
    return candidates[nextIdx] * base;
};
const buildTicksFromStep = (min: number, max: number, step: number, precision: number): number[] => {
    const ticks: number[] = [];
    if (!isFiniteNumber(min) || !isFiniteNumber(max) || !isFiniteNumber(step) || step <= 0)
        return ticks;
    if (max < min)
        return buildTicksFromStep(max, min, step, precision);
    const safeStep = step;
    const maxLoop = 1000;
    let v = min;
    for (let i = 0; i < maxLoop; i++) {
        const rv = normalizeZero(roundTo(v, precision));
        if (rv > max + EPS)
            break;
        if (ticks.length === 0 || !almostEqual(ticks[ticks.length - 1], rv))
            ticks.push(rv);
        if (rv > max - EPS)
            break;
        v = v + safeStep;
    }
    const rMax = normalizeZero(roundTo(max, precision));
    if (ticks.length === 0 || !almostEqual(ticks[ticks.length - 1], rMax))
        ticks.push(rMax);
    return ticks;
};
export const formatTickValue = (value: number, precision: number) => {
    if (!isFiniteNumber(value))
        return '';
    const p = clampInt(precision, 0, 12);
    const v = normalizeZero(roundTo(value, p));
    if (p === 0)
        return `${Math.round(v)}`;
    return v
        .toFixed(p)
        .replace(/\.?0+$/, '');
};
export const buildNiceTicks = (options: NiceTicksOptions): NiceTicksResult => {
    const maxTicks = clampInt(options.maxTicks ?? 7, 2, 12);
    const preferInteger = options.preferInteger !== false;
    const extend = options.extend !== false;
    const fixedStep = isFiniteNumber(options.step) && options.step! > 0 ? options.step! : null;
    let min = isFiniteNumber(options.min) ? options.min : 0;
    let max = isFiniteNumber(options.max) ? options.max : 0;
    if (max < min)
        [min, max] = [max, min];
    if (almostEqual(max, min)) {
        max = min + 1;
    }
    const range = max - min;
    const allowInteger = preferInteger && range >= 1;
    let step = fixedStep ?? niceStep(range / (maxTicks - 1), allowInteger);
    const boundPrecision = extend ? 0 : Math.max(countStepPrecision(min), countStepPrecision(max));
    let precision = Math.max(countStepPrecision(step), boundPrecision);
    let niceMin = extend ? Math.floor(min / step) * step : min;
    let niceMax = extend ? Math.ceil(max / step) * step : max;
    if (niceMax < niceMin)
        [niceMin, niceMax] = [niceMax, niceMin];
    if (almostEqual(niceMax, niceMin))
        niceMax = niceMin + step;
    for (let guard = 0; guard < 20; guard++) {
        const tickCount = Math.floor((niceMax - niceMin) / step + 0.5) + 1;
        if (tickCount <= maxTicks)
            break;
        step = nextNiceStep(step);
        precision = Math.max(countStepPrecision(step), boundPrecision);
        niceMin = extend ? Math.floor(min / step) * step : min;
        niceMax = extend ? Math.ceil(max / step) * step : max;
    }
    niceMin = normalizeZero(roundTo(niceMin, precision));
    niceMax = normalizeZero(roundTo(niceMax, precision));
    let ticks = buildTicksFromStep(niceMin, niceMax, step, precision);
    if (!extend) {
        const rMin = normalizeZero(roundTo(min, precision));
        const rMax = normalizeZero(roundTo(max, precision));
        if (ticks.length > 0) {
            if (!almostEqual(ticks[0], rMin))
                ticks.unshift(rMin);
            if (!almostEqual(ticks[ticks.length - 1], rMax)) {
                const last = ticks[ticks.length - 1];
                const tooClose = isFiniteNumber(last) && step > 0 && Math.abs(rMax - last) < step * 0.4;
                if (tooClose && ticks.length > 1) {
                    ticks[ticks.length - 1] = rMax;
                }
                else {
                    ticks.push(rMax);
                }
            }
        }
        else {
            ticks = [rMin, rMax];
        }
    }
    ticks = ticks
        .slice()
        .sort((a, b) => a - b)
        .filter((v, idx, arr) => idx === 0 || !almostEqual(v, arr[idx - 1]));
    return { min: niceMin, max: niceMax, step, ticks, precision };
};
