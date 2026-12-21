import { format } from 'echarts/core'
import { formatNumber } from '../data'

export function categoryAxisLabel(width: number, count: number) {
  return { width: Math.max(24, Math.min(140, (width - 100) / Math.max(1, count) - 8)), overflow: 'truncate', hideOverlap: true }
}

export function wrapChartText(text: string, width: number) {
  return text.split('\n').map(line => {
    const lines: string[] = []
    let current = ''
    for (const character of line) {
      if (current && format.getTextRect(current + character, '12px sans-serif').width > width) { lines.push(current); current = '' }
      current += character
    }
    return [...lines, current].join('\n')
  }).join('\n')
}

export function boxPlotTooltip(name: string, values: Array<number | null>, unit: string, width: number) {
  const summary = ['下须', 'Q1', '中位数', 'Q3', '上须'].map((label, index) => `${label} ${formatNumber(values[index])}${unit}`).join(' · ')
  return `${wrapChartText(name, width)}\n${wrapChartText(summary, width)}`
}
