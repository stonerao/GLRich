import { useEffect, useState } from 'react';
import { Button, Checkbox, EmptyState, FieldRow, Input, NumericField, Select, Spinner } from '@w3d/ui';
import { fetchHttpSourceAuth, saveHttpSourceAuth, testHttpSourceAuth, type HttpSource, type HttpSourceAuth } from '../../../../api/http-sources';
import { useAction, useResource } from '../../useResource';
import { AuthParameters } from './AuthParameters';

function Editor({ source, initial, writable, guard, saved }: { source: HttpSource; initial: HttpSourceAuth; writable: boolean; guard: (dirty: boolean, busy: boolean) => void; saved: () => void }) {
    const [value, setValue] = useState(initial), [baseline, setBaseline] = useState(JSON.stringify(initial)), [notice, setNotice] = useState(''), action = useAction(), dirty = JSON.stringify(value) !== baseline, disabled = !writable || action.busy;
    const patch = (input: Partial<HttpSourceAuth>) => { setValue(before => ({ ...before, ...input })); setNotice(''); action.setError(''); };
    const test = () => {
        setNotice('');
        void action.run(() => testHttpSourceAuth(source.id, value), result => {
            const feedback = value.mode === 'static' ? '固定凭据已配置，请运行引用此来源的接入验证上游认证'
                : result.tokenAvailable ? '认证成功，已取得凭据' : '无需认证';
            setNotice(feedback + ' · ' + result.durationMs + ' ms');
        });
    };
    useEffect(() => { guard(dirty, action.busy); return () => guard(false, false); }, [dirty, action.busy, guard]);
    return <section><div className="access-form-grid"><FieldRow label="认证方式"><Select label="HTTP来源认证方式" value={value.mode} disabled={disabled} options={[{ value: 'none', label: '无需认证' }, { value: 'static', label: '固定 ApiKey' }, { value: 'exchange', label: '认证接口换取 Token' }]} onValueChange={mode => patch({ mode: mode as HttpSourceAuth['mode'] })} /></FieldRow>
        {value.mode === 'static' && <FieldRow label="ApiKey" hint={value.apiKeyConfigured ? '已配置；留空保持现有值。' : '保存后可在请求参数值中引用。'}><Input aria-label="HTTP来源 ApiKey" type="password" autoComplete="new-password" disabled={disabled || value.clearApiKey} value={value.apiKey} onChange={event => patch({ apiKey: event.target.value })} /><label className="access-check-label"><Checkbox aria-label="清除HTTP来源 ApiKey" disabled={disabled || !value.apiKeyConfigured} checked={value.clearApiKey === true} onCheckedChange={clearApiKey => patch({ clearApiKey: clearApiKey === true })} />清除原值</label></FieldRow>}</div>
        {value.mode === 'exchange' && <><div className="access-form-grid"><FieldRow label="认证地址"><Input aria-label="HTTP认证地址" value={value.authUrl} disabled={disabled} placeholder="https://example.com/login" onChange={event => patch({ authUrl: event.target.value })} /></FieldRow><FieldRow label="请求方式"><Select label="HTTP认证请求方式" value={value.requestMethod} disabled={disabled} options={[{ value: 'POST', label: 'POST' }, { value: 'GET', label: 'GET' }]} onValueChange={requestMethod => patch({ requestMethod: requestMethod as HttpSourceAuth['requestMethod'] })} /></FieldRow><FieldRow label="Body类型"><Select label="HTTP认证 Body类型" value={value.bodyType} disabled={disabled} options={[{ value: 'form-urlencoded', label: '表单' }, { value: 'json', label: 'JSON' }]} onValueChange={bodyType => patch({ bodyType: bodyType as HttpSourceAuth['bodyType'] })} /></FieldRow><FieldRow label="Token响应路径"><Input aria-label="HTTP认证 Token路径" disabled={disabled} value={value.tokenKey} placeholder="data.token" onChange={event => patch({ tokenKey: event.target.value })} /></FieldRow><FieldRow label="有效期"><NumericField aria-label="HTTP认证有效分钟" value={value.tokenExpiry} min={1} step={1} unit="分钟" disabled={disabled} onValueCommit={tokenExpiry => patch({ tokenExpiry: tokenExpiry ?? 30 })} /></FieldRow></div><AuthParameters items={value.authParams} disabled={disabled} change={authParams => patch({ authParams })} /></>}
        <p className="muted">接入引用此来源后，在结构化Header、Query或Body的值中填写 {'{{auth.apiKey}}'}，兼容 {'【apiKey】'}。认证URL、参数名中不使用此变量。</p>
        {action.error && <p role="alert" className="form-error">{action.error}</p>}{notice && <p role="status">{notice}</p>}<div className="dialog-actions"><Button disabled={disabled || source.status !== 1} onClick={test}>{action.busy && <Spinner />}{value.mode === 'static' ? '检查凭据配置' : '测试当前认证'}</Button><Button variant="primary" disabled={disabled || !dirty} onClick={() => { void action.run(() => saveHttpSourceAuth(source.id, value), result => { setValue(result); setBaseline(JSON.stringify(result)); setNotice('认证配置已保存'); saved(); }); }}>保存认证配置</Button></div>
    </section>;
}
export function HttpAuthEditor({ source, writable, guard, saved }: { source: HttpSource; writable: boolean; guard: (dirty: boolean, busy: boolean) => void; saved: () => void }) {
    const resource = useResource(source.id, signal => fetchHttpSourceAuth(source.id, signal));
    return resource.loading ? <Spinner label="读取认证配置" /> : resource.error ? <EmptyState title="认证配置读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : resource.data && <Editor key={source.id} source={source} initial={resource.data} writable={writable} guard={guard} saved={saved} />;
}
