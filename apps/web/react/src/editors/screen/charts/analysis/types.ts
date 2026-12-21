import type { AnalysisAggregate as Aggregate, AnalysisRow } from '@w3d/screen-core';
import type { InsightTheme } from './theme-types';
export type { AnalysisAggregate as Aggregate, AnalysisRow, AnalysisSelection } from '@w3d/screen-core';
export type { InsightTheme, Palette } from './theme-types';
export type AnalysisKind = 'PivotTable' | 'Histogram' | 'BoxPlot' | 'Sunburst' | 'CalendarHeatmap'
  | 'ParallelCoordinates' | 'BulletChart' | 'RangeBandChart' | 'GanttChart' | 'StateTimeline'
  | 'CohortMatrix' | 'ContributionTree' | 'Sankey' | 'BarLine' | 'Heatmap' | 'Graph' | 'Pareto'

export interface AnalysisOption {
  heading: string
  themePreset: InsightTheme
  density: 'compact' | 'standard' | 'comfortable'
  dataMode: 'pending' | 'sample' | 'bound'
  analysisSourcePaused?: boolean
  dataset: { source: AnalysisRow[]; links?: AnalysisRow[] } | null
  fields: {
    entity: string; category: string; column: string; value: string; target: string
    time: string; start: string; end: string; status: string; lower: string; upper: string
    cohort: string; period: string; denominator: string
  }
  dimensions: string[]
  metrics: string[]
  labels: Record<string, string>
  aggregate: Aggregate
  unit: string
  timeZone: string
  binCount: number
  pageSize: number
  calendarYear: string
  intervalMeaning: string
  updatedAt: string
  staleAfterSeconds: number
  showLegend: boolean
  interactionScope: string
  timeScope?: string
  timeFilter?: 'none' | 'range' | 'cursor'
  filterScope?: string
  filterFields?: import('./filters/model').InsightFilterFields
  groupByEntity?: boolean
  selectionMode?: 'entities' | 'records'
  tableMode?: 'pivot' | 'records'
  columns?: Array<{ field: string; title: string }>
  rowKey?: string
  qualityFields?: string[]
  dataDomain?: string
  intervalRows?: boolean
  secondaryUnit?: string
  showTarget?: boolean
  paretoThreshold?: string
  energyComparisonFields?: { year: string; previous: string }
  showYear?: boolean
  showPrevious?: boolean
  thresholdMin?: number | null
  thresholdMax?: number | null
  graphFields?: { name: string; parent: string; source: string; target: string; relation: string; edgeId: string }
  graphLayout?: 'circular' | 'force'
  graphDirection?: 'both' | 'upstream' | 'downstream'
  graphFocus?: unknown
  cohortWindowField?: string
  ganttFields?: { task: string; label: string; progress: string; resources: string; dependencies: string; actualStart: string; actualEnd: string }
  ganttProgressUnit?: 'percent' | 'ratio'
  ganttView?: 'tasks' | 'resources'
  ganttShowActual?: boolean
  ganttShowDependencies?: boolean
  biQuery?: import('./query/model').BIQueryConfig
}


export interface AnalysisStatistics {
  measure: (rows: AnalysisRow[]) => number | null
  count: (rows: AnalysisRow[]) => number
  minimum: (rows: AnalysisRow[]) => number | null
  complete: (rows: AnalysisRow[]) => boolean
}
