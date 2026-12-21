import type { InsightFilterSource } from '@w3d/screen-core'
import { analysisTimestamp as timestamp } from '@w3d/screen-core'
import type { InsightQuerySource } from '../charts/analysis/query/model'

export function inspectQuality(sources: Record<string,InsightFilterSource>, now:number, staleSeconds:number) {
  return Object.entries(sources).map(([id,source])=>{
    const diagnostic=source.diagnostics
    const required=diagnostic?.requiredFields || []
    const timeField=diagnostic?.timeField || source.fields.time
    let missing=0, invalidTimes=0, dataTime:number|null=null
    for(const row of source.rows){
      for(const field of required){const value=row[field];if(value==null || typeof value==='string' && !value.trim() || typeof value==='number' && !Number.isFinite(value)) missing++}
      if(timeField){const at=timestamp(row[timeField]);if(at===null) invalidTimes++;else dataTime=dataTime===null?at:Math.max(dataTime,at)}
    }
    const stale=dataTime!==null && staleSeconds>0 && now-dataTime>staleSeconds*1000
    const status=diagnostic?.status || ''
    const label=status==='error'?'请求失败':status==='missingModelId'?'数据源未配置':status==='loading'?'正在请求':diagnostic?.mode==='pending'?'待接入':!source.rows.length?'空数据':status==='ok'?diagnostic?.live?'最近请求成功':'静态数据':'状态未报告'
    return {id,title:diagnostic?.title || '未命名来源',mode:diagnostic?.mode || 'bound',label,error:status==='error',message:diagnostic?.message || '',
      rows:source.rows.length,required:required.length,missing,cells:source.rows.length*required.length,invalidTimes,dataTime,stale,updatedAt:diagnostic?.updatedAt || ''}
  })
}

export function inspectQueryQuality(sources: Record<string, InsightQuerySource>, now: number, staleSeconds: number) {
  return Object.entries(sources).map(([id, source]) => {
    const checked = source.total !== null && source.total.valid !== null && source.metric !== null
    const checkedAt = source.asOf ? Date.parse(source.asOf) : NaN
    return {
      id, scope: 'query' as const, title: source.title, mode: source.mode,
      label: source.status === 'error' ? '查询失败' : source.status === 'loading' ? '正在查询' : source.status === 'pending' ? '待接入' : source.status === 'empty' ? '空结果' : '最近查询成功',
      error: source.status === 'error', message: source.message, rows: source.total?.rows ?? null,
      missing: checked ? source.total!.rows - source.total!.valid! : null, cells: checked ? source.total!.rows : null,
      required: checked ? 1 : 0, metric: source.metric, invalidTimes: null, dataTime: null, stale: false,
      requestStale: Number.isFinite(checkedAt) && staleSeconds > 0 && now - checkedAt > staleSeconds * 1000,
      updatedAt: source.asOf
    }
  })
}
