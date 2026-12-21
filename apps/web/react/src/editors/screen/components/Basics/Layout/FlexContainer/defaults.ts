export const option = {}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"w":400,"h":300,"x":0,"y":0,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false}, containerConfig: {"padding":10,"contentOffsetTop":0,"contentOffsetLeft":0,"contentOffsetRight":0,"contentOffsetBottom":0,"overflow":"hidden","layout":"free","background":"transparent","border":{"width":1,"color":"rgba(255, 255, 255, 0.2)","style":"solid","radius":4},"flexConfig":{"direction":"row","justifyContent":"flex-start","alignItems":"flex-start","gap":10},"flexItemAutoWidth":false,"gridConfig":{"columns":2,"rows":2,"gap":10}} };
value.containerConfig.layout = 'flex';
value.containerConfig.flexConfig.direction = 'row';
value.containerConfig.flexConfig.justifyContent = 'flex-start';
value.containerConfig.flexConfig.alignItems = 'flex-start';

 return value;
}
