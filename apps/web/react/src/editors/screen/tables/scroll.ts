import { analysisRows as rowsOf } from '@w3d/screen-core'
import type { AnalysisRow } from '@w3d/screen-core'

export function scrollSource(data: unknown[][], columns: Array<{key:string}>): AnalysisRow[] {
  return data.map(row=>Object.fromEntries(columns.map((column,index)=>[column.key,row[index]])))
}

export function scrollDataset(data: unknown, columns: Array<{key:string}>, aliases: Record<string,string> = {}): unknown[][] {
  if (Array.isArray(data) && (!data.length || Array.isArray(data[0]))) return data
  return rowsOf(data).map(row=>columns.map(column=>Object.hasOwn(row,aliases[column.key] || column.key)?row[aliases[column.key] || column.key]:row[column.key]))
}

export function scrollWindow(data: unknown[][], offset: number, rowHeight: number, height: number) {
  if (!data.length) return { offset: 0, rows: [] }
  const start = Math.floor(offset / rowHeight) % data.length
  const count = Math.min(data.length, Math.ceil(height / rowHeight) + 2)
  return { offset: offset % rowHeight, rows: Array.from({length:count},(_,i)=>{
    const index=(start+i)%data.length
    return {cells:data[index],_originalIndex:index,_key:`row-${index}`}
  }) }
}

export const legacyCycleLength = (length: number, count: number) => length > count && length < 2 * count ? length * 2 : length

export function legacyTableWindow(data: unknown[][], start: number, count: number, page: boolean) {
  const length = data.length
  if (!length) return []
  const cycle = legacyCycleLength(length, count)
  const size = length > count ? count + (page ? count : 1) : length
  return Array.from({ length: size }, (_, position) => {
    const scroll = (start + position) % cycle, index = scroll % length
    return { cells: data[index], _originalIndex: index, _scroll: scroll, _position: position, _key: `row-${index}-${position}` }
  })
}

export function scrollAnchor(previous: unknown[][], next: unknown[][], offset: number, rowHeight: number, previousColumn: number, nextColumn: number) {
  if (!previous.length || !next.length) return {offset:0,error:''}
  const oldIndex=Math.floor(offset/rowHeight)%previous.length, remainder=offset%rowHeight
  const fallback=Math.min(oldIndex,next.length-1)*rowHeight+remainder
  if(previousColumn<0||nextColumn<0)return{offset:fallback,error:''}
  const value=previous[oldIndex][previousColumn]
  if((typeof value!=='string'&&typeof value!=='number')||value===''||(typeof value==='number'&&!Number.isFinite(value)))return{offset:fallback,error:'当前行缺少有效记录键，保留原阅读序号'}
  const matches=next.flatMap((row,index)=>Object.is(row[nextColumn],value)?[index]:[])
  return matches.length===1?{offset:matches[0]*rowHeight+remainder,error:''}:{offset:fallback,error:matches.length?'记录键重复，无法锚定更新位置':'原阅读记录已移除，保留相邻序号'}
}
