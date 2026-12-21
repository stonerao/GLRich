export const option = {
    dataset: '我是渐变文本',
    size: 20,
    gradient: {
        from: '#0000FFFF',
        to: '#00FF00FF',
        deg: 45
    }
};
export const attr = {
    x: 50,
    y: 50,
    w: 500,
    h: 300,
    offsetX: 0,
    offsetY: 0,
    zIndex: 1
};
export const createDefaults = () => ({
    option: structuredClone(option),
    attr: structuredClone(attr)
});
