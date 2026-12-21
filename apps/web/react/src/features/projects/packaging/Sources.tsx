import { Button, FormField, Input, Select } from '@w3d/ui';
import type { PackageSource } from '../../../api/runtime-export';

const labels = { http: 'HTTP', websocket: 'WebSocket', platform: '平台服务' };

export function sourceIssue(source: PackageSource) {
    if (source.mode === 'snapshot') return '';
    const target = source.target.trim();
    const protocol = source.type === 'websocket' ? /^wss?:\/\//i : /^https?:\/\//i;
    if (!protocol.test(target) || !URL.canParse(target))
        return source.type === 'websocket' ? '请输入 ws:// 或 wss:// 服务地址' : '请输入 http:// 或 https:// 服务地址';
    const url = new URL(target);
    if (url.port === '0' || /[\s?#@\\"'$`;{}]/.test(target) || !/^[/a-zA-Z0-9_~%.-]*$/.test(url.pathname))
        return '地址仅支持服务器地址和路径前缀，请检查端口并移除凭据、参数和特殊字符';
    if (source.type === 'platform' && /\/api\/?$/i.test(url.pathname)) return '平台服务地址请省略末尾的 /api';
    return '';
}

export function localSource(source: PackageSource) {
    return source.mode === 'live' && !sourceIssue(source) && /^(localhost|127\..+|0\.0\.0\.0|\[::1\])$/i.test(new URL(source.target).hostname);
}

export function PackageSources({ sources, change }: { sources: PackageSource[]; change(sources: PackageSource[]): void }) {
    const apply = (mode: PackageSource['mode']) => change(sources.map(source => ({ ...source, mode })));
    const update = (item: PackageSource, patch: Partial<PackageSource>) => change(sources.map(source => source === item ? { ...source, ...patch } : source));
    const allowOffline = sources.every(source => source.canSnapshot);
    if (!sources.length) return <p role="status">未检测到需要配置的接口源，可继续检查资源。</p>;
    return <>
        <div className="package-source-head">
            <strong>共 {sources.length} 个接口源</strong>
            <Button size="sm" onClick={() => apply('live')}>全部实时</Button>
            <Button size="sm" disabled={!allowOffline} onClick={() => apply('snapshot')}>全部快照</Button>
        </div>
        <p className="muted">可逐项选择实时代理或本地快照。快照只展示已经保存的数据。{!allowOffline && '部分来源需要联网或缺少可用快照。'}</p>
        {sources.map(source => <section className="package-source" key={source.id}>
            <div className="package-fields">
                <FormField label={source.name + ' · ' + labels[source.type]} error={sourceIssue(source)}>
                    {props => <Input {...props} autoComplete="off" spellCheck={false} disabled={source.mode !== 'live'} required
                        value={source.target} onChange={event => update(source, { target: event.target.value })} />}
                </FormField>
                <FormField label="运行方式">{props => <Select {...props} label={source.name + '的运行方式'} value={source.mode}
                    onValueChange={value => update(source, { mode: value === 'live' ? 'live' : 'snapshot' })}
                    options={[{ value: 'live', label: '实时代理' }, { value: 'snapshot', label: '本地快照', disabled: !source.canSnapshot }]} />}</FormField>
            </div>
            {source.mode === 'live' && source.type === 'platform' && <p className="muted">填写不含 /api 的平台部署地址。运行时需连接平台，受保护的数据需使用业务账号登录。</p>}
            {localSource(source) && <p className="package-warning">该地址指向本机，请确认交付电脑已部署对应服务。</p>}
            {source.uses.length > 0 && <details>
                <summary>查看引用位置（{source.uses.length}）</summary>
                <ul>{source.uses.map((use, index) => <li key={index}>{use}</li>)}</ul>
            </details>}
        </section>)}
    </>;
}
