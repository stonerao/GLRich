import { labelOf, rowsOf } from '../data'
import { recordIdentities } from '../selection'
import type { AnalysisOption, AnalysisRow, Palette } from '../types'
import { wrapChartText } from './labels'
import { graphFields } from '../../hybrids/defaults'

export { graphFields } from '../../hybrids/defaults'
export function graphDataset(data: unknown): NonNullable<AnalysisOption['dataset']> {
  return { source: rowsOf(data), links: (data as { links?: AnalysisRow[] } | null)?.links ?? [] }
}

export function entityGraph(rows: AnalysisRow[], option: AnalysisOption, palette: Palette, width = 720) {
  const fields = { ...graphFields, ...option.graphFields }, entity = option.fields.entity
  const allRows = rowsOf(option.dataset), identities = recordIdentities(allRows, entity)
  if (identities.error) throw new Error(`实体关系：${identities.error}`)
  const key = (value: unknown) => JSON.stringify([value]), all = new Map(allRows.map(row => [key(row[entity]), row]))
  const visible = new Map(rows.map(row => [key(row[entity]), row]))
  const links = option.dataset?.links || []
  if (!Array.isArray(links) || links.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error('links 必须是结构化关系对象数组')
  const relationships = links.map((row, index) => ({ row, source: row[fields.source], target: row[fields.target], label: labelOf(row[fields.relation] ?? '关系'), edgeId: row[fields.edgeId] ?? null, id: `edge-${index}` }))
  for (const [index, row] of allRows.entries()) {
    const parent = row[fields.parent]
    if (parent !== undefined && parent !== null && parent !== '') relationships.push({ row: { source: parent, target: row[entity], relation: '上级关系' }, source: parent, target: row[entity], label: '上级关系', edgeId: null, id: `parent-${index}` })
  }
  for (const link of relationships) if (!all.has(key(link.source)) || !all.has(key(link.target))) throw new Error('关系引用了来源中不存在的实体，请补齐实体或修正关系')
  let nodes = rows
  const focus = option.graphFocus
  if (focus !== undefined) {
    const selected = key(focus)
    if (!visible.has(selected)) throw new Error('当前条件中没有此实体，请返回全部实体')
    const neighbors = new Set([selected])
    for (const link of relationships) {
      if (option.graphDirection !== 'upstream' && key(link.source) === selected) neighbors.add(key(link.target))
      if (option.graphDirection !== 'downstream' && key(link.target) === selected) neighbors.add(key(link.source))
    }
    nodes = rows.filter(row => neighbors.has(key(row[entity])))
  }
  const shown = new Map(nodes.map(row => [key(row[entity]), row]))
  const shownRelationships = relationships.filter(link => shown.has(key(link.source)) && shown.has(key(link.target)))
  const labelWidth = Math.max(40, Math.min(160, width * .25))
  if (nodes.length > 1000 || shownRelationships.length > 5000) throw new Error('实体关系最多展示 1000 个节点、5000 条关系，请先筛选或查询分层数据')
  if (option.graphLayout === 'force' && nodes.length > 200) throw new Error('超过 200 个实体请切换环形布局或先筛选')
  const data = nodes.map(row => ({ id: key(row[entity]), entity: row[entity], name: labelOf(row[fields.name] ?? row[entity]), value: 1, sourceRows: [row], selectionValue: { type: 'entity', entity: row[entity] }, symbolSize: 30 }))
  const edges = shownRelationships.map(link => {
    const source = shown.get(key(link.source))!, target = shown.get(key(link.target))!
    return { id: link.id, source: key(link.source), target: key(link.target), name: link.label,
      caption: `${labelOf(source[fields.name] ?? link.source)} → ${labelOf(target[fields.name] ?? link.target)} · ${link.label}`,
      sourceRows: [...new Set([source, target])], selectionValue: { type: 'relationship', source: link.source, target: link.target, relationship: link.row, edgeId: link.edgeId } }
  })
  return {
    grid: undefined, xAxis: undefined, yAxis: undefined, legend: { show: false },
    tooltip: { formatter: (params: any) => wrapChartText(params.data.caption || `${params.data.name}\n实体引用 ${typeof params.data.entity}：${String(params.data.entity)}`, Math.max(24, width - 40)) },
    series: [{ type: 'graph', layout: option.graphLayout === 'force' ? 'force' : 'circular', roam: true, draggable: false,
      left: 24, right: labelWidth + 24, top: 24, bottom: 24,
      data, links: edges, edgeSymbol: ['none', 'arrow'], edgeSymbolSize: 8,
      label: { show: nodes.length <= 100, color: palette.text, position: 'right', width: labelWidth, overflow: 'truncate' },
      itemStyle: { color: palette.accent }, lineStyle: { color: palette.muted, curveness: .1 },
      emphasis: { focus: 'adjacency', lineStyle: { width: 3 } }, force: { repulsion: 160, edgeLength: 100, layoutAnimation: false } }],
  }
}
