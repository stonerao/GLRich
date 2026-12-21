export const option = {
  direction: 'horizontal' as 'horizontal' | 'vertical',
  align: 'start' as 'start' | 'center' | 'end',
  color: 'rgba(176, 230, 255, 0.92)',
  innerColor: 'rgba(255, 255, 255, 0.92)',
  glowColor: 'rgba(73, 179, 255, 0.88)',
  tailColor: 'rgba(73, 179, 255, 0.55)',
  thickness: 2,
  innerThickness: 1,
  showInnerLine: true,
  showGlow: true,
  showTail: true,
  tailLength: 64,
  tailThickness: 1,
  glowWidth: 220,
  glowOpacity: 0.8,
  splitCount: 2,
  splitGap: 80,
  splitWidth: 14,
  splitThickness: 2,
  opacity: 1
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 420;
value.attr.h = 24;

 return value;
}
