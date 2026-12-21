import { numeric, timestamp, labelOf, dimensionAxis } from '../data'
import type { AnalysisOption, AnalysisRow, Palette } from '../types'
import { graphic } from 'echarts/core'
import { insightThemes } from '../themes'
import { wrapChartText } from './labels'

export function intervals(rows: AnalysisRow[], option: AnalysisOption, palette: Palette, gantt: boolean, width = 720) {
  const categories = [...new Set(rows.map(row => labelOf(row[option.fields.category]))) ]
  const states = [...new Set(rows.map(row => labelOf(row[option.fields.status]))) ]
  const valid = rows.flatMap(row => {
    const start = timestamp(row[option.fields.start])
    const end = timestamp(row[option.fields.end])
    if (start === null || end === null) return []
    if (end < start) throw new Error('结束时间必须晚于或等于开始时间')
    return [{ row, start, end, category: labelOf(row[option.fields.category]), status: labelOf(row[option.fields.status]) }]
  })
  if (!gantt) {
    for (const category of categories) {
      const spans = valid.filter(item => item.category === category).sort((a, b) => a.start - b.start)
      if (spans.some((item, index) => index > 0 && item.start < spans[index - 1].end)) throw new Error(`${category} 的状态区间重叠，请先明确状态优先级`)
    }
  }
  const fractional = valid.some(item => item.start % 1000 !== 0 || item.end % 1000 !== 0)
  const formatTime = (value: number) => new Intl.DateTimeFormat('zh-CN', { timeZone: option.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', ...(fractional ? { fractionalSecondDigits: 3 } as const : {}), hour12: false }).format(value)
  const extent = valid.reduce((range, item) => ({ start: Math.min(range.start, item.start), end: Math.max(range.end, item.end) }), { start: Infinity, end: -Infinity })
  const duration = extent.end - extent.start
  const axisFormat: Intl.DateTimeFormatOptions = duration >= 86400000 ? { ...(duration >= 31536000000 ? { year: 'numeric' } : {}), month: '2-digit', day: '2-digit' } : { hour: '2-digit', minute: '2-digit', hour12: false, ...(duration < 3600000 ? { second: '2-digit' } : {}), ...(duration < 1000 ? { fractionalSecondDigits: 3 } : {}) }
  return {
    grid: { left: 100, right: 24, top: 30, bottom: 64 },
    xAxis: { type: 'time', splitNumber: 4, axisLabel: { hideOverlap: true, formatter: (value: number) => new Intl.DateTimeFormat('zh-CN', { timeZone: option.timeZone, ...axisFormat }).format(value) } }, yAxis: { type: 'category', data: categories, inverse: true, axisLabel: { width: 84, overflow: 'truncate' } },
    dataZoom: [{ type: 'inside', filterMode: 'weakFilter' }, { type: 'slider', bottom: 10, height: 18, filterMode: 'weakFilter' }],
    tooltip: { trigger: 'item', renderMode: 'richText', formatter: (params: any) => wrapChartText(`${params.data.name}\n${formatTime(params.value[1])} → ${formatTime(params.value[2])}\n时长 ${((params.value[2] - params.value[1]) / 60000).toFixed(1)} 分钟`, Math.max(24, width - 40)) },
    series: states.map((status, stateIndex) => ({
      type: 'custom', name: status, encode: { x: [1, 2], y: 0 },
      renderItem: (params: any, api: any) => {
        const start = api.coord([api.value(1), api.value(0)])
        const end = api.coord([api.value(2), api.value(0)])
        const height = api.size([0, 1])[1] * .6
        const shape = graphic.clipRectByRect({ x: start[0], y: start[1] - height / 2, width: Math.max(end[0] - start[0], 2), height }, params.coordSys)
        return shape ? { type: 'rect', shape, style: { fill: palette.colors[stateIndex % palette.colors.length] } } : null
      },
      data: valid.filter(item => item.status === status).map(item => ({ name: `${item.category} · ${status}`, value: [categories.indexOf(item.category), item.start, item.end], sourceRows: [item.row] }))
    }))
  }
}

export function rangeBand(rows: AnalysisRow[], option: AnalysisOption) {
  const groups = dimensionAxis(rows, option.fields.entity)
  if (groups.length > 16) throw new Error('区间带最多同时比较 16 个实体，请先筛选')
  let formatter: Intl.DateTimeFormat | undefined
  const format = (time: number) => {
    formatter ||= new Intl.DateTimeFormat('zh-CN', { timeZone: option.timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    return formatter.format(time)
  }
  const palette = insightThemes[option.themePreset] || insightThemes['bi-light']
  const captions = groups.map(group => String(group.rows[0][option.filterFields?.label || 'name'] ?? group.label))
  const names = captions.map((name,index)=>captions.filter(caption=>caption===name).length>1?`${name} · ${groups[index].label}`:name)
  const series = groups.flatMap((group, index) => {
    const seen = new Set<number>(), color = palette.colors[index % palette.colors.length]
    const values = group.rows.map(row => {
      const time = timestamp(row[option.fields.time]), lower = numeric(row[option.fields.lower]), upper = numeric(row[option.fields.upper])
      if (time === null) throw new Error('区间带需要有效时间；日期时间必须包含时区')
      if (seen.has(time)) throw new Error('同一实体在同一时刻有多条区间观测，请先按明确口径聚合')
      seen.add(time)
      if (lower !== null && upper !== null && lower > upper) throw new Error('区间下限不能大于上限')
      return { row, time, lower, upper, actual: numeric(row[option.fields.value]) }
    }).sort((a,b)=>a.time-b.time)
    const datum = (item: typeof values[number], value: number | null) => ({ value:[item.time,value],caption:`${names[index]} · ${format(item.time)}`,actual:item.actual,lower:item.lower,upper:item.upper,sourceRows:[item.row],selectionValue:item.time })
    const stack = `range:${group.key}`
    return [
      { name:names[index],type:'line',stack,stackStrategy:'all',symbol:'none',lineStyle:{opacity:0},areaStyle:{opacity:0},tooltip:{show:false},data:values.map(item=>datum(item,item.lower !== null && item.upper !== null ? item.lower : null)) },
      { name:names[index],type:'line',stack,stackStrategy:'all',symbol:'none',lineStyle:{opacity:0},areaStyle:{opacity:.2,color},data:values.map(item=>datum(item,item.upper === null || item.lower === null ? null : item.upper-item.lower)) },
      { name:names[index],type:'line',connectNulls:false,showSymbol:true,sampling:'lttb',itemStyle:{color},lineStyle:{color},data:values.map(item=>datum(item,item.actual)) }
    ]
  })
  return {
    xAxis: { type: 'time', axisLabel:{formatter:format,hideOverlap:true} },
    yAxis: { type: 'value', name: option.unit, scale: true },
    legend:{show:option.showLegend,type:'scroll',data:names,textStyle:{color:palette.muted}},
    dataZoom: [{ type: 'inside' }],
    tooltip:{formatter:(params:any)=>`${params.data.caption}\n实际：${params.data.actual ?? '—'}${option.unit}\n${option.intervalMeaning || '来源区间'}：${params.data.lower ?? '—'} ～ ${params.data.upper ?? '—'}${option.unit}`},
    series
  }
}
