export const depthEasing: Record<string, (t: number) => number> = {
    none: () => 1,
    linear: t => t,
    bounce: t => {
        const n = 7.5625, d = 2.75;
        if (t < 1 / d) return n * t * t;
        if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
        if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
        return n * (t -= 2.625 / d) * t + 0.984375;
    },
    elastic: t => {
        const c = 2 * Math.PI / 3;
        return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c) + 1;
    },
    circOut: t => Math.sqrt(1 - Math.pow(t - 1, 2)),
    quadOut: t => 1 - (1 - t) * (1 - t),
    sineOut: t => Math.sin(t * Math.PI / 2),
    cubicOut: t => 1 - Math.pow(1 - t, 3)
};
