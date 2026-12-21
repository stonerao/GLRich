import { aggregate, completeAggregate, dayInZone, dimensionAxis, formatNumber, groupRows, numeric, quantile } from '../data'
import type { AnalysisOption, AnalysisRow, AnalysisStatistics, Palette } from '../types'
import { insightThemes } from '../themes'
import { missingMatrixSeries } from './heatmap'
import { boxPlotTooltip, categoryAxisLabel, wrapChartText } from './labels'

function missingObservationGraphic(count: number, option: AnalysisOption) {
  return { type: 'text', left: 'center', top: 'middle', style: {
    text: `${count} 条记录无有效数值观测`, fill: (insightThemes[option.themePreset] || insightThemes['bi-light']).muted, fontSize: 12
  } }
}

export function histogram(rows: AnalysisRow[], option: AnalysisOption) {
  const values = rows.map(row => ({ row, value: numeric(row[option.fields.value]) })).filter(item => item.value !== null)
  if (!values.length) return { series: [], graphic: rows.length ? missingObservationGraphic(rows.length, option) : [] }
  let min = Infinity, max = -Infinity
  for (const item of values) { min = Math.min(min, item.value as number); max = Math.max(max, item.value as number) }
  const count = min === max ? 1 : Math.max(1, Math.min(100, Math.floor(option.binCount)))
  const span = max - min, width = span / count
  const boundaries = Array.from({ length: count + 1 }, (_, index) => {
    if (index === 0) return min
    if (index === count) return max
    if (Number.isFinite(width) && width > 0) return min + width * index
    const weight = index / count
    return Number.isFinite(span) ? min + span * weight : min * (1 - weight) + max * weight
  })
  const bins = Array.from({ length: count }, (_, index) => ({
    start: boundaries[index], end: boundaries[index + 1], rows: [] as AnalysisRow[]
  }))
  for (const item of values) {
    let low = 0, high = count - 1
    while (low < high) { const middle = Math.floor((low + high + 1) / 2); if ((item.value as number) >= boundaries[middle]) low = middle; else high = middle - 1 }
    bins[low].rows.push(item.row)
  }
  return {
    xAxis: { type: 'category', name: option.unit, nameLocation: 'middle', nameGap: 32, data: bins.map((bin, index) => `${bin.start.toPrecision(4)}–${bin.end.toPrecision(4)}${index === count - 1 ? ']' : ')'}`) },
    yAxis: { type: 'value', name: '样本数', minInterval: 1 },
    series: [{ type: 'bar', barCategoryGap: '2%', data: bins.map(bin => ({ value: bin.rows.length, sourceRows: bin.rows, range: [bin.start, bin.end] })) }]
  }
}

export function boxPlot(rows: AnalysisRow[], option: AnalysisOption, width = 720) {
  const groups = [...groupRows(rows, [option.fields.category]).values()]
  const outliers: Array<Record<string, unknown>> = []
  const boxes = groups.map((group, index) => {
    const values = group.rows.map(row => numeric(row[option.fields.value])).filter((value): value is number => value !== null).sort((a, b) => a - b)
    if (!values.length) return { value: [null, null, null, null, null], sourceRows: group.rows }
    const q1 = quantile(values, .25) as number
    const median = quantile(values, .5) as number
    const q3 = quantile(values, .75) as number
    const distance = (q3 - q1) * 1.5
    const inside = values.filter(value => value >= q1 - distance && value <= q3 + distance)
    for (const row of group.rows) {
      const value = numeric(row[option.fields.value])
      if (value !== null && (value < q1 - distance || value > q3 + distance)) outliers.push({ value: [index, value], sourceRows: [row] })
    }
    return { value: [Math.min(q1, inside[0]), q1, median, q3, Math.max(q3, inside[inside.length - 1])], sourceRows: group.rows }
  })
  return {
    ...(rows.length && boxes.every(box => box.value.every(value => value === null)) ? { graphic: missingObservationGraphic(rows.length, option) } : {}),
    xAxis: { type: 'category', data: groups.map(group => group.labels[0]), axisLabel: categoryAxisLabel(width, groups.length) },
    yAxis: { type: 'value', name: option.unit, scale: true },
    tooltip: { formatter: (params: { name: string; seriesType: string; data: { value: Array<number | null> } }) => params.seriesType === 'boxplot' ? boxPlotTooltip(params.name, params.data.value, option.unit, Math.max(24, width - 40)) : `${wrapChartText(params.name, Math.max(24, width - 40))}\n离群值 ${formatNumber(params.data.value[1])}${option.unit}` },
    series: [{ name: '线性插值分位数 / 1.5 IQR', type: 'boxplot', data: boxes }, { name: '离群样本', type: 'scatter', data: outliers }]
  }
}

export function calendarHeatmap(rows: AnalysisRow[], option: AnalysisOption, statistics?: AnalysisStatistics) {
  const dates = new Map<string, AnalysisRow[]>()
  for (const row of rows) {
    const date = dayInZone(row[option.fields.time], option.timeZone)
    if (!date) throw new Error('日历需要有效日期；日期时间必须包含时区')
    const items = dates.get(date) || []
    items.push(row)
    dates.set(date, items)
  }
  if (option.calendarYear && !/^\d{4}$/.test(option.calendarYear)) throw new Error('日历年份须为四位年份')
  const data = [...dates].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => ({ value: [date, statistics ? statistics.measure(items) : completeAggregate(items, option.fields.value, option.aggregate)], caption: date, selectionValue: date, sourceRows: items }))
  const year = /^\d{4}$/.test(option.calendarYear) ? option.calendarYear : String(data[0]?.value[0] || new Date().getUTCFullYear()).slice(0, 4)
  const visible = data.filter(item => String(item.value[0]).startsWith(year) && item.value[1] !== null)
  const numbers = visible.map(item => Number(item.value[1]))
  const missing = data.filter(item => String(item.value[0]).startsWith(year) && item.value[1] === null)
  const palette = insightThemes[option.themePreset] || insightThemes['bi-light']
  // 观测层高于日历底格，避免底格截获已观测日期和缺测日期的点击。
  return {
    grid: undefined, xAxis: undefined, yAxis: undefined,
    calendar: { range: year, top: 36, bottom: 58, left: 42, right: 18, cellSize: ['auto', 'auto'], yearLabel: { show: false }, dayLabel: { nameMap: 'ZH', firstDay: 1, color: palette.muted }, monthLabel: { nameMap: 'ZH', color: palette.muted }, itemStyle: { color: palette.surface, borderColor: palette.border, borderWidth: 1 }, splitLine: { lineStyle: { color: palette.muted, width: 1 } } },
    visualMap: { min: numbers.length ? Math.min(...numbers) : 0, max: numbers.length ? Math.max(...numbers) : 1, seriesIndex: 0, calculable: true, show: option.showLegend && numbers.length > 0, orient: 'horizontal', left: 'center', bottom: 0 },
    tooltip: { formatter: (params: { data: { caption: string; value: [string, number]; measurement?: null } }) => `${params.data.caption}\n${params.data.measurement === null ? '有记录，观测不完整' : `${params.data.value[1]}${option.unit}`}` },
    series: [{ name: option.unit, type: 'heatmap', coordinateSystem: 'calendar', z: 3, itemStyle: { borderColor: palette.accent, borderWidth: 1 }, data: visible }, {
      name: '观测不完整', type: 'custom', coordinateSystem: 'calendar', z: 3,
      itemStyle: { color: palette.border },
      data: missing.map(item => ({ ...item, value: [item.value[0]], measurement: null })),
      renderItem: (params: { coordSys: { cellWidth: number; cellHeight: number } }, api: { coord: (values: Array<string | number>) => number[]; value: (index: number) => string | number }) => {
        const point = api.coord([api.value(0)]), { cellWidth, cellHeight } = params.coordSys
        return { type: 'group', children: [
          { type: 'rect', shape: { x: point[0] - cellWidth / 2, y: point[1] - cellHeight / 2, width: cellWidth, height: cellHeight }, style: { fill: palette.surface, stroke: palette.border } },
          { type: 'text', style: { x: point[0], y: point[1], text: '—', fill: palette.muted, align: 'center', verticalAlign: 'middle' } }
        ] }
      }
    }]
  }
}

export function cohortMatrix(rows: AnalysisRow[], option: AnalysisOption, palette: Palette = insightThemes[option.themePreset] || insightThemes['bi-light']) {
  const { cohort, period, value, denominator } = option.fields
  const groups = new Map<string, AnalysisRow[]>(), windows = new Set<number>()
  for (const row of rows) {
    const observation = numeric(row[period]), identity = row[cohort]
    if (!['string','number'].includes(typeof identity) || identity === '' || (typeof identity === 'number' && !Number.isFinite(identity))) throw new Error('队列引用必须明确，数字 0 与文本 0 分开处理')
    if (observation === null || !Number.isInteger(observation) || observation < 0) throw new Error('观察期必须是非负整数')
    const state = option.cohortWindowField ? row[option.cohortWindowField] : undefined
    if (state !== undefined && !['observed','pending','missing'].includes(String(state))) throw new Error('窗口状态须为 observed、pending 或 missing')
    if ((state === 'pending' || state === 'missing') && numeric(row[value]) !== null) throw new Error('未成熟／缺测窗口不能同时含有观测数值')
    if (state === 'observed' && numeric(row[value]) === null) throw new Error('已观测窗口需要有效人数，真实 0 有效')
    const amount = numeric(row[value]), base = numeric(row[denominator])
    if (amount !== null && (base === null || base <= 0)) throw new Error('已观测窗口必须提供大于 0 的同期分母')
    if (amount !== null && (amount < 0 || amount > (base as number))) throw new Error('留存人数必须在 0 与同期分母之间')
    const key = JSON.stringify([identity, observation])
    const group = groups.get(key)
    if (group) group.push(row); else groups.set(key, [row])
    windows.add(observation)
  }
  const cohorts = dimensionAxis(rows, cohort), periods = [...windows].sort((a,b)=>a-b)
  if (cohorts.length * periods.length > 4096) throw new Error('队列矩阵最多展示 4096 个窗口，请先缩小队列或观察期')
  const data: any[] = [], missing: any[] = [], labels = cohorts.length <= 20 && periods.length <= 20
  for (const [y, group] of cohorts.entries()) for (const [x, observation] of periods.entries()) {
    const sourceRows = groups.get(JSON.stringify([group.value, observation])) || [], caption = `${group.label} · 第 ${observation} 期`
    const unknown = !sourceRows.length || sourceRows.some(row => numeric(row[value]) === null)
    if (unknown) {
      const pending = sourceRows.some(row => option.cohortWindowField && row[option.cohortWindowField] === 'pending')
      missing.push({ value: [x,y], caption, measurement: null, windowState: pending ? '未成熟窗口' : '无完整观测', sourceRows: sourceRows.length ? sourceRows : undefined }); continue
    }
    const numerator = aggregate(sourceRows,value,'sum') as number, base = aggregate(sourceRows,denominator,'sum') as number, measurement = numerator / base * 100
    data.push({ value:[x,y,measurement],caption,measurement,numerator,denominator:base,sourceRows })
  }
  return {
    xAxis: { type: 'category', data: periods.map(period => `第 ${period} 期`) },
    yAxis: { type: 'category', data: cohorts.map(group=>group.key), axisLabel:{formatter:(key:string)=>cohorts.find(group=>group.key===key)?.label || key} },
    visualMap: { min: 0, max: 100, seriesIndex:0, dimension:2, show: option.showLegend, orient: 'horizontal', bottom: 0, left: 'center' },
    tooltip:{formatter:(params:any)=>`${params.data.caption}\n${params.data.measurement === null ? params.data.windowState : `${params.data.numerator} / ${params.data.denominator} = ${params.data.measurement.toFixed(1)}%`}`},
    series: [{ type: 'heatmap', progressive:1000, label: { show: labels, formatter: (params: { value: number[] }) => `${params.value[2].toFixed(1)}%` }, data },missingMatrixSeries(missing,palette,labels)]
  }
}
