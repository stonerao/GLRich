export function radarMax(value: number) {
    if (value <= 0) return 100;
    const magnitude = 10 ** Math.floor(Math.log10(value));
    return [1, 2, 5, 10].find(step => value <= step * magnitude)! * magnitude;
}
