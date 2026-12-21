import type { DataRecord } from '@w3d/screen-core';

export const carouselIndex = (index: number, count: number) => count ? (index % count + count) % count : 0;

export function carouselLayout(option: DataRecord, count: number) {
    const effect = String(option.effect || 'slide'), centered = option.centeredSlides === true;
    const perView = effect === 'custom' ? 1 : Math.max(1, Math.min(count || 1, Number(option.slidesPerview) || 1));
    const views = count ? effect === 'slide' && !centered ? Math.max(0, Math.ceil(count - perView)) + 1 : count : 0;
    return { effect, centered, perView, views, looped: effect === 'slide' && perView === 1 && count > 1 };
}

export function cardOffset(index: number, current: number, count: number) {
    const offset = carouselIndex(index - current, count);
    return offset > count / 2 ? offset - count : offset;
}
