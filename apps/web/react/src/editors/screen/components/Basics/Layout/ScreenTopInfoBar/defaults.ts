export const option = {
  leftLabel: '当前时间',
  showTime: true,
  timeFormat: 'HH:mm:ss',
  dateFormat: 'YYYY-MM-DD dddd',
  rightLabel: '系统状态',
  rightValue: '运行中',
  rightSubValue: 'ONLINE',
  leftTagText: 'REALTIME',
  rightTagText: 'NORMAL',
  centerReserveWidth: 760,
  barHeight: 46,
  paddingX: 28,
  labelColor: 'rgba(190, 225, 247, 0.78)',
  valueColor: '#e9f6ff',
  subValueColor: 'rgba(161, 220, 255, 0.86)',
  timeColor: '#f4fbff',
  borderColor: 'rgba(93, 162, 214, 0.34)',
  background: 'linear-gradient(180deg, rgba(8, 23, 36, 0.88) 0%, rgba(5, 16, 26, 0.6) 100%)',
  glowColor: 'rgba(67, 170, 255, 0.22)',
  splitColor: 'rgba(127, 195, 233, 0.28)',
  tagTextColor: '#def5ff',
  tagBackground: 'rgba(46, 116, 156, 0.26)',
  tagBorderColor: 'rgba(115, 205, 255, 0.32)',
  titleUnderlineColor: 'rgba(125, 213, 255, 0.76)',
  cornerColor: 'rgba(164, 225, 255, 0.9)',
  showCorners: true,
  showBottomLine: true
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 1920;
value.attr.h = 68;

 return value;
}
