import { projectDataSources, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { resolvePondRequest, sourceMode } from './request';

const units: Record<string, string> = { second: '秒', minute: '分', hour: '时', day: '天' };
const interval = (value: unknown, unit: unknown) => value === undefined || value === null ? '未设置' : String(value) + ' ' + (units[String(unit || 'second')] || String(unit));

export function requestSummaryRows(request: DataRecord, global: DataRecord) {
    const leaf = resolvePondRequest(request, global);
    if (sourceMode(leaf) !== 1) return [];
    if (sourceMode(request) === 5) return [
        ['项目接口', projectDataSources(global).find(source => source.id === request.projectDataSourceId)?.name || '未选择'],
        ['接口地址', String(leaf.requestUrl || '未设置')], ['请求方式', String(leaf.requestHttpType || 'get').toUpperCase()],
        ['项目刷新间隔', interval(leaf.requestInterval, leaf.requestIntervalUnit)]
    ];
    return [
        ['请求类型', Number(leaf.requestContentType) === 1 ? 'SQL 请求' : '普通请求'],
        ['请求方式', String(leaf.requestHttpType || 'get').toUpperCase()],
        ['组件间隔', request.requestInterval === undefined || request.requestInterval === null ? sourceMode(request) === 2 ? '继承公共接口' : '继承全局' : interval(request.requestInterval, request.requestIntervalUnit)],
        ...(sourceMode(request) === 2 ? [['公共接口间隔', leaf.requestInterval === undefined || leaf.requestInterval === null ? '继承全局' : interval(leaf.requestInterval, leaf.requestIntervalUnit)]] : []),
        ['全局间隔', interval(global.requestInterval, global.requestIntervalUnit)],
        ['全局接口前缀', String(global.requestOriginUrl || '未设置')],
        ['组件接口地址', String(leaf.requestUrl || '未设置')]
    ];
}

export function RequestSummary({ component, global }: { component: ScreenComponent; global: DataRecord }) {
    let rows: string[][];
    try { rows = requestSummaryRows(record(component.request), global); }
    catch (reason) { return <p role="alert" className="form-error">{reason instanceof Error ? reason.message : '公共接口配置无效'}</p>; }
    if (!rows.length) return null;
    return <section className="screen-request-summary" aria-label="HTTP 请求摘要"><h3>请求配置</h3><dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>;
}
