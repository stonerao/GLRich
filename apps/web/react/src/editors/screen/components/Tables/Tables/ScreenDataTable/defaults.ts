import dataJson from './data.json'
export interface ScreenTableColumn {
  key: string
  title: string
  width?: number
  align?: 'left' | 'center' | 'right'
  unit?: string
  valueColor?: string
  unitColor?: string
}

export interface ScreenStatusRule {
  field: string
  matchValue: string
  color: string
}

export interface ScreenDataTableOption {
  dataset: Array<Record<string, any>> | { source?: Array<Record<string, any>>; dimensions?: string[] }
  title: string
  showTitleIcon: boolean
  titleIconType: 'builtin' | 'image'
  titleIconUrl: string
  columns: ScreenTableColumn[]
  statusRules: ScreenStatusRule[]
  titleHeight: number
  titleFontSize: number
  titleLetterSpacing: number
  titleColor: string
  titleBackground: string
  titleBorderColor: string
  titleAccentColor: string
  titleIconSize: number
  titlePaddingX: number
  bodyPaddingX: number
  bodyPaddingTop: number
  bodyPaddingBottom: number
  tableBackground: string
  headerColor: string
  headerFontSize: number
  headerLetterSpacing: number
  rowHeight: number
  rowGap: number
  rowFontSize: number
  rowFontWeight: number
  rowTextColor: string
  rowOddBackground: string
  rowEvenBackground: string
  rowHoverBackground: string
  unitColor: string
  cellHorizontalPadding: number
}

export const option: ScreenDataTableOption = {
  dataset: dataJson,
  title: '一级标题-长',
  showTitleIcon: true,
  titleIconType: 'builtin',
  titleIconUrl: '',
  columns: [
    { key: 'index', title: '序号', width: 120, align: 'left' },
    { key: 'status', title: '风机状态', width: 170, align: 'left' },
    { key: 'direction', title: '风向', width: 140, align: 'left' },
    { key: 'speed', title: '实时风速', width: 180, align: 'left', unit: 'm/s' },
    { key: 'deviation', title: '对风误差', width: 180, align: 'left' },
    { key: 'power', title: '有功功率', width: 160, align: 'left', unit: 'kW' }
  ],
  statusRules: [
    { field: 'status', matchValue: '正常', color: '#FFFFFF' }
  ],
  titleHeight: 34,
  titleFontSize: 16,
  titleLetterSpacing: 2,
  titleColor: '#FFFFFF',
  titleBackground: 'linear-gradient(180deg, rgba(21, 41, 61, 0.98) 0%, rgba(13, 23, 34, 0.98) 100%)',
  titleBorderColor: 'rgba(81, 164, 231, 0.28)',
  titleAccentColor: '#3CCCCC',
  titleIconSize: 16,
  titlePaddingX: 12,
  bodyPaddingX: 12,
  bodyPaddingTop: 16,
  bodyPaddingBottom: 0,
  tableBackground: 'transparent',
  headerColor: '#3CCCCC',
  headerFontSize: 14,
  headerLetterSpacing: 2,
  rowHeight: 26,
  rowGap: 13,
  rowFontSize: 14,
  rowFontWeight: 600,
  rowTextColor: '#FFFFFF',
  rowOddBackground: 'rgba(14, 24, 35, 0)',
  rowEvenBackground: 'rgba(20, 34, 47, 0.88)',
  rowHoverBackground: 'rgba(38, 67, 89, 0.95)',
  unitColor: 'rgba(255, 255, 255, 0.4)',
  cellHorizontalPadding: 10
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 1000;
value.attr.h = 300;

 return value;
}
