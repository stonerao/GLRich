export const CHART_AI_COMMAND_EVENT = 'glrich-chart-ai-command'

export type ChartAIPanelTab = 'pages' | 'layers' | 'components'

export type ChartAICommandAction = 'panel:open'

export interface ChartAICommandDetail {
  action: ChartAICommandAction
  rawText: string
  tab?: ChartAIPanelTab
  handled?: boolean
}
