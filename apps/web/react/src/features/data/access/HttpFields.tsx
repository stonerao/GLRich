import { Button, Checkbox, CommitTextField, FieldRow, Input, NumericField, Select, Textarea } from '@w3d/ui';
import { Link } from 'react-router-dom';
import { fetchHttpSources } from '../../../api/http-sources';
import { useResource } from '../useResource';
import type { HttpConfig, HttpPair } from '../../../api/data-access';

function Pairs({ label, items, change, disabled, secrets = false, encodings = false }: { label: string; items: HttpPair[]; change: (value: HttpPair[]) => void; disabled?: boolean; secrets?: boolean; encodings?: boolean }) {
    const patch = (index: number, value: Partial<HttpPair>) => change(items.map((item, i) => i === index ? { ...item, ...value } : item));
    return <section className="access-pairs"><div className="section-heading"><h3>{label}</h3><Button size="sm" disabled={disabled} onClick={() => change([...items, { key: '', value: '', enabled: true }])}>添加{label}</Button></div>
        {items.map((item, index) => <div className={'access-pair' + (encodings ? ' access-encoded-pair' : '')} key={index}><Checkbox aria-label={label + '启用 ' + (index + 1)} disabled={disabled} checked={item.enabled !== false} onCheckedChange={enabled => patch(index, { enabled: enabled === true })} />
            <CommitTextField label={label + '名称 ' + (index + 1)} value={item.key} disabled={disabled} onValueCommit={key => patch(index, { key })} />
            <CommitTextField label={label + '值 ' + (index + 1)} type={item.secret ? 'password' : 'text'} value={item.value} disabled={disabled} onValueCommit={value => patch(index, { value })} />
            {encodings && <Select label={label + '编码 ' + (index + 1)} value={item.encoding || 'none'} disabled={disabled} options={['none', 'UrlEncode', 'Base64', 'MD5', 'Date2Stamp', 'Date2Stamps', 'Date2Str14', 'Date2Str8', 'Date2Str6', 'Date2Day', 'Date2Month', 'Date2Year'].map(value => ({ value, label: value === 'none' ? '不编码' : value }))} onValueChange={encoding => patch(index, { encoding })} />}
            {secrets && <label className="access-check-label"><Checkbox aria-label={label + '敏感值 ' + (index + 1)} checked={item.secret === true} disabled={disabled} onCheckedChange={secret => patch(index, { secret: secret === true })} />敏感值</label>}
            <Button size="sm" variant="ghost" disabled={disabled} aria-label={'删除' + label + ' ' + (index + 1)} onClick={() => change(items.filter((_, i) => i !== index))}>移除</Button></div>)}
    </section>;
}
export function HttpFields({ value, change, disabled, lockedSource = false, legacyEncoding = false, compact = false }: { value: HttpConfig; change: (value: HttpConfig) => void; disabled?: boolean; lockedSource?: boolean; legacyEncoding?: boolean; compact?: boolean }) {
    const patch = (next: Partial<HttpConfig>) => change({ ...value, ...next });
    const sources = useResource('http-sources', fetchHttpSources, !lockedSource);
    const path = <FieldRow label="响应数据路径" hint="留空使用完整响应，如 data.items。"><CommitTextField label="HTTP 响应路径" disabled={disabled} value={value.responsePath} onValueCommit={responsePath => patch({ responsePath })} /></FieldRow>;
    const timeout = <FieldRow label="超时时间"><NumericField aria-label="HTTP 超时毫秒" value={value.timeoutMs ?? 10000} min={1} unit="ms" disabled={disabled} onValueCommit={timeoutMs => patch({ timeoutMs: timeoutMs ?? 10000 })} /></FieldRow>;
    const advanced = <>
        <p className="muted">参数引用使用 {'{{params.参数名}}'}{legacyEncoding ? '，兼容 ${参数名}' : ''}；来源认证引用 {'{{auth.apiKey}}'}，兼容 {'【apiKey】'}。敏感凭据也可引用获准的服务端变量。</p>
        <Pairs label="请求头" items={value.headers || []} disabled={disabled} secrets change={headers => patch({ headers })} />
        <Pairs label="查询参数" items={value.queryParams || []} disabled={disabled} encodings={legacyEncoding} change={queryParams => patch({ queryParams })} />
        <FieldRow label="请求体类型"><Select label="HTTP 请求体类型" value={value.bodyType || 'none'} disabled={disabled} options={[['none', '无请求体'], ['json', 'JSON'], ['form-urlencoded', '表单'], ['multipart', 'Multipart 表单'], ['raw', '原始文本']].map(([value, label]) => ({ value, label }))} onValueChange={bodyType => patch({ bodyType })} /></FieldRow>
        {value.bodyType === 'form-urlencoded' || value.bodyType === 'multipart' ? <Pairs label="表单参数" items={value.bodyParams || []} disabled={disabled} change={bodyParams => patch({ bodyParams })} /> : value.bodyType && value.bodyType !== 'none' && <Textarea aria-label="HTTP 请求体" disabled={disabled} rows={7} spellCheck={false} value={value.bodyText || ''} onChange={event => patch({ bodyText: event.target.value })} />}
    </>;
    return <section className={compact ? 'access-source-http' : 'access-section'}>{!compact && <h2>HTTP 请求</h2>}<div className="access-http-address"><Select label="HTTP 请求方法" value={value.method} disabled={disabled} options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(value => ({ value, label: value }))} onValueChange={method => patch({ method })} />
        <Input aria-label="HTTP 请求地址" value={value.url ?? ''} disabled={disabled} placeholder="https://example.com/api/metrics" onChange={event => patch({ url: event.target.value })} /></div>
        {!lockedSource && <><FieldRow label={compact ? '认证来源' : 'HTTP来源'} hint={compact ? undefined : '绑定来源后可使用其认证信息；不绑定则沿用独立请求。'}><Select label="接入HTTP来源" value={value.sourceId || 'none'} disabled={disabled || sources.loading} options={[{ value: 'none', label: compact ? '独立请求' : '独立请求（不绑定来源）' }, ...(sources.data || []).map(source => ({ value: source.id, label: source.sourceName + (source.status === 1 ? '' : '（已停用）') }))]} onValueChange={sourceId => patch({ sourceId: sourceId === 'none' ? undefined : sourceId })} /></FieldRow>{sources.error && <p className="form-error" role="alert">{sources.error}<Button size="sm" onClick={sources.reload}>重试读取来源</Button></p>}{!disabled && !compact && <Button asChild size="sm" variant="ghost"><Link to="/glrich/dataaccess?sourceType=http&manageHttpSources=1">管理HTTP来源与认证</Link></Button>}</>}
        {compact ? <>{path}<details className="access-source-options"><summary>请求设置</summary>
            {!disabled && !lockedSource && <Button asChild size="sm" variant="ghost"><Link to="/glrich/dataaccess?sourceType=http&manageHttpSources=1">管理 HTTP 来源与认证</Link></Button>}
            {advanced}{timeout}</details></> : <>{advanced}<div className="access-form-grid">{path}{timeout}</div></>}
    </section>;
}
