import { aggregate, dimensionAxis, numeric } from '../data'
import type { AnalysisOption, AnalysisRow, Palette } from '../types'

export function paretoModel(rows: AnalysisRow[], option: AnalysisOption) {
  if (!['sum', 'count'].includes(option.aggregate)) throw new Error('帕累托只支持非负数值求和或原始记录计数')
  if (option.aggregate === 'sum' && rows.some(row => numeric(row[option.fields.value]) === null || numeric(row[option.fields.value])! < 0)) {
    throw new Error('帕累托贡献需要完整的非负数值；缺测与负值不能作为零或从总计中略去')
  }
  const items = dimensionAxis(rows, option.fields.category).map(item => ({ ...item, value: aggregate(item.rows, option.fields.value, option.aggregate)! }))
  return rankPareto(items, option, rows.length)
}

export function rankPareto<T extends { key: string; label: string; value: number }>(items: T[], option: Pick<AnalysisOption, 'paretoThreshold' | 'aggregate' | 'unit'>, rows: number) {
  const threshold = option.paretoThreshold || '80'
  if (!['80', '90', '95'].includes(threshold)) throw new Error('请选择已声明的累计贡献阈值')
  if (items.length > 4096) throw new Error('帕累托超过 4096 个类别，请先增加筛选；未展示部分贡献')
  const sorted = [...items].sort((a, b) => b.value - a.value)
  const total = sorted.reduce((sum, item) => sum + item.value, 0)
  if (!Number.isFinite(total)) throw new Error('帕累托总值超出当前显示范围，请缩放来源单位')
  let running = 0
  const ranked = sorted.map((item, index) => {
    running += item.value
    return { ...item, share: total > 0 ? item.value / total * 100 : null, cumulative: total > 0 ? index === items.length - 1 ? 100 : running / total * 100 : null }
  })
  const cutIndex = ranked.findIndex(item => item.cumulative !== null && item.cumulative >= Number(threshold))
  return { items: ranked, total, threshold: Number(threshold), cutIndex, rows, unit: option.aggregate === 'count' ? '条' : option.unit }
}

export type ParetoModel = ReturnType<typeof paretoModel>

export function paretoChart(model: { items: { key: string; label: string; value: number; cumulative: number | null }[]; total: number; unit: string; threshold: number }, palette: Palette, option: AnalysisOption) {
  return {
    animation: false, color: [palette.accent, palette.warning], backgroundColor: 'transparent', textStyle: { color: palette.text },
    legend: { show: option.showLegend, type: 'scroll', top: 0, textStyle: { color: palette.text } },
    tooltip: { trigger: 'axis', renderMode: 'richText', confine: true, backgroundColor: palette.surface, borderColor: palette.border, textStyle: { color: palette.text } },
    grid: { left: 16, right: 24, top: 56, bottom: model.items.length > 30 ? 60 : 18, containLabel: true },
    xAxis: { type: 'category', data: model.items.map(item => item.label), axisLabel: { color: palette.muted, hideOverlap: true }, axisLine: { lineStyle: { color: palette.border } } },
    yAxis: [
      { type: 'value', name: model.unit, axisLabel: { color: palette.muted }, nameTextStyle: { color: palette.muted }, splitLine: { lineStyle: { color: palette.border } } },
      { type: 'value', name: '累计贡献 %', min: 0, max: 100, axisLabel: { color: palette.muted, formatter: '{value}%' }, nameTextStyle: { color: palette.muted }, splitLine: { show: false } }
    ],
    dataZoom: model.items.length > 30 ? [{ type: 'inside', startValue: 0, endValue: 29 }, { type: 'slider', bottom: 8, height: 16, startValue: 0, endValue: 29 }] : [],
    series: [
      { name: `贡献值${model.unit ? ` (${model.unit})` : ''}`, type: 'bar', yAxisIndex: 0, data: model.items.map(item => ({ value: item.value, sourceKey: item.key })) },
      { name: '累计贡献 (%)', type: 'line', yAxisIndex: 1, connectNulls: false, data: model.items.map(item => ({ value: item.cumulative, sourceKey: item.key })),
        markLine: model.total > 0 ? { silent: true, symbol: ['none', 'none'], label: { formatter: `${model.threshold}%`, position: 'insideEndTop', color: palette.warning }, lineStyle: { color: palette.warning }, data: [{ yAxis: model.threshold }] } : undefined }
    ]
  }
}
