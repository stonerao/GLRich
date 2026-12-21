import { aggregate, groupRows, labelOf, numeric, timestamp } from '../data'
import type { AnalysisOption, AnalysisRow } from '../types'

/** 只表达同一计量明细的层级分配；不把区域层级伪装成物理管网拓扑。 */
export function energyFlow(rows: AnalysisRow[], option: AnalysisOption) {
  if (!option.dimensions.length) throw new Error('请配置能耗分配的逐级维度')
  if (rows.some(row => option.dimensions.some(field => row[field] === null || row[field] === undefined || row[field] === ''))) throw new Error('分配维度存在缺失，请明确来源')
  if (rows.some(row => numeric(row[option.fields.value]) === null)) throw new Error('能耗存在缺测，不能用部分流量代替完整总量')
  if (rows.some(row => numeric(row[option.fields.value])! < 0)) throw new Error('负流量需要明确方向，请使用原始节点与连线模式')
  const nodes = new Map<string, { name: string; caption: string; value: number; sourceRows: AnalysisRow[] }>()
  const links = new Map<string, { source: string; target: string; value: number; sourceRows: AnalysisRow[]; caption: string }>()
  const root = JSON.stringify([])
  nodes.set(root, { name: root, caption: '能耗合计', value: 0, sourceRows: [] })
  for (const row of rows) {
    const value = numeric(row[option.fields.value])!
    nodes.get(root)!.value += value; nodes.get(root)!.sourceRows.push(row)
    let parent = root
    const path: unknown[] = []
    for (const field of option.dimensions) {
      path.push(row[field])
      const id = JSON.stringify(path), caption = labelOf(row[field])
      const node = nodes.get(id) || { name: id, caption, value: 0, sourceRows: [] }
      node.value += value; node.sourceRows.push(row); nodes.set(id, node)
      const key = JSON.stringify([parent, id])
      const link = links.get(key) || { source: parent, target: id, value: 0, sourceRows: [], caption: `${nodes.get(parent)!.caption} → ${caption}` }
      link.value += value; link.sourceRows.push(row); links.set(key, link)
      parent = id
    }
  }
  const total = nodes.get(root)!.value
  return {
    grid: undefined, xAxis: undefined, yAxis: undefined, legend: { show: false },
    graphic: total === 0 ? [{ type: 'text', left: 'center', top: 'middle', style: { text: '当前能耗合计为 0', fill: '#8da7b9', fontSize: 14 } }] : [],
    tooltip: { formatter: (item: any) => `${item.data.caption}\n${item.data.value} ${option.unit}` },
    series: [{ type: 'sankey', top: 16, bottom: 16, left: 12, right: 96, nodeGap: 10, draggable: false, emphasis: { focus: 'adjacency' }, labelLayout: { hideOverlap: true },
      label: { formatter: (item: any) => item.data.caption, width: 90, overflow: 'truncate', fontSize: 12, textBorderWidth: 0 }, lineStyle: { color: 'source', opacity: 0.35 },
      data: total === 0 ? [] : [...nodes.values()], links: total === 0 ? [] : [...links.values()] }],
  }
}

export function zeroEnergyBranches(rows: AnalysisRow[], option: AnalysisOption) {
  const groups = [...groupRows(rows, option.dimensions)]
    .filter(([, group]) => group.rows.every(row => numeric(row[option.fields.value]) === 0))
  const counts = new Map<string, number>()
  for (const [, group] of groups) {
    const caption = group.labels.join(' / ')
    counts.set(caption, (counts.get(caption) || 0) + 1)
  }
  return groups.map(([id, group]) => {
    const caption = group.labels.join(' / ')
    const labels = counts.get(caption)! > 1 ? option.dimensions.map(field => {
      const value = group.rows[0][field]
      const type = typeof value === 'string' ? '文本' : typeof value === 'number' ? '数值' : typeof value === 'boolean' ? '布尔' : JSON.stringify(value)
      return `${labelOf(value)}（${type}）`
    }) : group.labels
    return { id, caption: labels.join(' / '), sourceRows: group.rows }
  })
}

function trendTimeLabels(times: number[], timeZone: string) {
  const year = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric' })
  const includeYear = new Set(times.map(time => year.format(time))).size > 1
  const base: Intl.DateTimeFormatOptions = { timeZone, ...(includeYear ? { year: 'numeric' } : {}), month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
  const precision: Intl.DateTimeFormatOptions[] = [{}, { second: '2-digit' }, { second: '2-digit', fractionalSecondDigits: 3 }, { second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'shortOffset' }]
  let labels: string[] = []
  for (const extra of precision) {
    const formatter = new Intl.DateTimeFormat('zh-CN', { ...base, ...extra })
    labels = times.map(time => formatter.format(time))
    if (new Set(labels).size === times.length) return labels
  }
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1)
  return labels.map((label, index) => counts.get(label)! > 1 ? `${label} (${times[index]} ms)` : label)
}

export function energyCostTrend(rows: AnalysisRow[], option: AnalysisOption) {
  if (!option.unit || !option.secondaryUnit) throw new Error('请分别声明左右轴的计量单位')
  const byTime = new Map<number, AnalysisRow[]>()
  for (const row of rows) {
    const time = timestamp(row[option.fields.time])
    if (time === null) throw new Error('趋势需要有效的观测时间')
    const group = byTime.get(time) || []
    group.push(row); byTime.set(time, group)
  }
  const groups = [...byTime].map(([time, rows]) => ({ time, rows })).sort((a, b) => a.time - b.time)
  const sum = (items: AnalysisRow[], field: string) => items.some(row => numeric(row[field]) === null) ? null : aggregate(items, field, 'sum')
  const series = [
    { type: 'bar', name: `${option.labels[option.fields.value] || '能耗'} (${option.unit})`, yAxisIndex: 0, data: groups.map(group => ({ value: sum(group.rows, option.fields.value), sourceRows: group.rows })) },
    { type: 'line', name: `${option.labels[option.fields.denominator] || '费用'} (${option.secondaryUnit})`, yAxisIndex: 1, connectNulls: false, data: groups.map(group => ({ value: sum(group.rows, option.fields.denominator), sourceRows: group.rows })) },
  ]
  if (option.showTarget) series.push({ type: 'line', name: `${option.labels[option.fields.target] || '能耗目标'} (${option.unit})`, yAxisIndex: 0, connectNulls: false, data: groups.map(group => ({ value: sum(group.rows, option.fields.target), sourceRows: group.rows })) })
  for (const comparison of [{ enabled: option.showYear, field: option.energyComparisonFields?.year, label: '去年同期' }, { enabled: option.showPrevious, field: option.energyComparisonFields?.previous, label: '上期同期' }]) {
    if (!comparison.enabled) continue
    const field = comparison.field
    if (!field) throw new Error(`请映射${comparison.label}值字段；不会推算历史值`)
    series.push({ type: 'line', name: `${comparison.label} (${option.unit})`, yAxisIndex: 0, connectNulls: false, data: groups.map(group => ({ value: sum(group.rows, field), sourceRows: group.rows })) })
  }
  return {
    grid: { top: 56, left: 48, right: 48, bottom: 44, containLabel: true },
    xAxis: { type: 'category', data: trendTimeLabels(groups.map(group => group.time), option.timeZone), axisLabel: { hideOverlap: true } },
    yAxis: [{ type: 'value', name: option.unit }, { type: 'value', name: option.secondaryUnit, splitLine: { show: false } }],
    series,
  }
}
