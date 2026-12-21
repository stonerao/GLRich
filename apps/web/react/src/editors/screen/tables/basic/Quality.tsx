import { useEffect, useState } from 'react';
import type { ScreenRendererProps } from '../../types';
import { AnalysisFrame } from '../../charts/analysis/Frame';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { recordCell } from '../../charts/analysis/records/model';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { inspectQuality, inspectQueryQuality } from '../quality';
import type { BasicOption } from './types';

export function QualityTable({ component }: ScreenRendererProps) {
    const option = component.option as unknown as BasicOption, scope = useInsightScope(), sample = option.dataMode === 'sample', sources = useInsightValue(scope.filterSources(option.filterScope, sample)), queries = useInsightValue(scope.querySources(option.filterScope)), [now, setNow] = useState(Date.now), visible = usePageVisibility();
    useEffect(() => { if (visible && option.qualityStaleSeconds > 0) setNow(Date.now()); }, [visible, option.qualityStaleSeconds, sources, queries]);
    useControlClock(visible && option.qualityStaleSeconds > 0, 30000, () => setNow(Date.now()));
    const reports = [...inspectQuality(sources, now, option.qualityStaleSeconds).map(row => ({ ...row, scope: 'rows' as const, requestStale: false, metric: null })), ...(sample ? [] : inspectQueryQuality(queries, now, option.qualityStaleSeconds))], unchecked = reports.filter(row => row.scope === 'query' ? row.missing === null : !row.required).length, checked = reports.some(row => row.scope === 'query' ? row.missing !== null : Boolean(row.required)), message = !option.filterScope ? '请配置需要监测的数据组' : !reports.length ? '该组暂无运行中的数据来源' : '';
    return <AnalysisFrame option={option} subtitle={sample ? '示例来源' : '当前运行组件'} footer="按同组运行组件统计；查询匹配与已加载记录分开，未查询的字段与观测时间保持未知。静态数据与最近请求成功不代表持续正常。">
        {message ? <p role="status">{message}</p> : <><dl className="screen-table-quality-metrics">{[['来源', reports.length], ['请求失败', reports.filter(row => row.error).length], ['已知数据过期', reports.filter(row => row.stale).length], ['已检查缺测', checked ? reports.reduce((sum, row) => sum + (row.missing || 0), 0) : '—']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{unchecked > 0 && <span>{unchecked} 个来源未检查</span>}<div className="screen-table-record-scroll" tabIndex={0} aria-label="来源质量明细"><table><thead><tr><th>来源</th><th>运行状态</th><th>数据时间</th><th>缺测检查</th></tr></thead><tbody>{reports.map(row => <tr key={row.id}><td>{row.title}<small>{row.mode === 'sample' ? '示例' : row.mode === 'pending' ? '待接入' : '真实来源'} · {row.scope === 'query' ? '查询匹配' : '已加载'} {row.rows ?? '—'} 条</small></td><td>{row.label}{row.message && <small>{row.message}</small>}{row.stale && <small>数据已过期</small>}{row.requestStale && <small>查询快照已过期</small>}</td><td>{row.scope === 'query' ? '未查询观测时间' : row.dataTime === null ? '未提供有效时间' : recordCell(row.dataTime, true, option.timeZone)}{Boolean(row.invalidTimes) && <small>无效时间 {row.invalidTimes} 条</small>}{row.updatedAt && <small>{row.scope === 'query' ? '统计查询' : '组件更新'} {recordCell(row.updatedAt, true, option.timeZone)}</small>}</td><td>{row.scope === 'query' ? row.missing === null ? '原始字段未检查' : `${row.missing} / ${row.cells} 条度量缺测` : row.required ? `${row.missing} / ${row.cells} 个单元缺测` : '未声明检查字段'}{row.metric && <small>仅 {row.metric} 的 NULL 检查，其它字段未检查</small>}</td></tr>)}</tbody></table></div></>}
    </AnalysisFrame>;
}
