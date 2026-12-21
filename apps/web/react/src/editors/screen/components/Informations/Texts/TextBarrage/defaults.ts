export const option = {
    dataset: '让数字化看得见',
    fontSize: 32,
    fontColor: '#ffffff',
    fontWeight: 'normal',
    letterSpacing: 5,
    showShadow: true,
    boxShadow: 'none',
    hShadow: 0,
    vShadow: 0,
    blurShadow: 8,
    colorShadow: '#0075ff',
    animationTime: 0,
    animationSpeed: 50
};
export const attr = {
    x: 50,
    y: 50,
    w: 500,
    h: 70,
    offsetX: 0,
    offsetY: 0,
    zIndex: -1
};
export const preview = { overFlowHidden: true };
export const createDefaults = () => ({
    option: structuredClone(option),
    attr: structuredClone(attr),
    preview: structuredClone(preview)
});
