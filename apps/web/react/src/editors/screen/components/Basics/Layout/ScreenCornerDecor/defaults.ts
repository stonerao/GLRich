export const option = {
  position: 'top-left' as 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right',
  color: 'rgba(172, 228, 255, 0.96)',
  glowColor: 'rgba(82, 183, 255, 0.92)',
  tailColor: 'rgba(82, 183, 255, 0.6)',
  horizontalLength: 120,
  verticalLength: 120,
  thickness: 2,
  innerThickness: 1,
  tailLength: 56,
  tailThickness: 1,
  notchLength: 22,
  notchAngle: 36,
  showDot: true,
  dotSize: 6,
  dotOffset: 18,
  showTail: true,
  showInnerLine: true,
  showGlow: true,
  opacity: 1
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 180;
value.attr.h = 180;

 return value;
}
