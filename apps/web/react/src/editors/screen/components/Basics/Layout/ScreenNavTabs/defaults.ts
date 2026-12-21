export interface NavTabItem {
  key: string
  label: string
}

export const option = {
  tabs: [
    { key: 'overview', label: '总览' },
    { key: 'monitor', label: '监测' },
    { key: 'warn', label: '预警' },
    { key: 'command', label: '指挥' }
  ] as NavTabItem[],
  activeKey: 'overview',
  gap: 12,
  paddingX: 16,
  paddingY: 8,
  radius: 10,
  navBackground: 'rgba(7, 22, 35, 0.52)',
  navBorderColor: 'rgba(92, 165, 215, 0.24)',
  navGlowColor: 'rgba(71, 180, 255, 0.18)',
  itemBackground: 'rgba(14, 39, 58, 0.42)',
  itemBorderColor: 'rgba(98, 174, 226, 0.18)',
  itemTextColor: 'rgba(214, 239, 255, 0.82)',
  activeBackground: 'linear-gradient(180deg, rgba(34, 125, 183, 0.42) 0%, rgba(18, 86, 132, 0.56) 100%)',
  activeBorderColor: 'rgba(116, 211, 255, 0.4)',
  activeTextColor: '#f5fbff',
  activeGlowColor: 'rgba(79, 193, 255, 0.34)',
  textSize: 16,
  letterSpacing: 2,
  showBottomLine: true,
  bottomLineColor: 'rgba(82, 202, 255, 0.82)',
  bottomLineWidth: 32,
  bottomLineHeight: 2
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 560;
value.attr.h = 72;

 return value;
}
