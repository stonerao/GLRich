export const option = {
    componentInteractEventKey: 'click',
    dataset:
        '这是一段示例文本内容，支持多行显示和数据绑定。您可以通过配置数据模型来动态更新文本内容。',
    fontFamily: '微软雅黑',
    fontColor: 'rgba(255,255,255,1)',
    fontWeight: 'normal',
    fontSize: 12,
    lineHeight: 20,
    textAlign: 'left',
    verticalAlign: 'flex-start',
    backgroundColor: 'rgba(0, 0, 0, 0)',
    backgroundImage: '',
    borderColor: '#5e6975',
    borderWidth: 1,
    showEllipsis: false,
    showScrollbar: true,
    visible: true,
    animationType: 'none',
    animationSpeed: 50,
    animationDelay: 0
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
