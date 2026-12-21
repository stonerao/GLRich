import { useState, useSyncExternalStore } from 'react';
import { Badge, Button, Dialog, DialogContent, EmptyState } from '@w3d/ui';
import { asRecord, protocolConnections, type Config, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import type { ProtocolConnectionState } from '../../../runtime/data/protocols.js';
import { ProtocolConnectionForm, protocolOptions } from './Form.js';

const idle = () => () => {}, empty: ProtocolConnectionState[] = [], noStates = () => empty;
const date = (value: number | null | undefined) => value == null ? '--' : new Date(value).toLocaleString('zh-CN', { hour12: false });
const statusLabel = { idle: '待模拟测试', online: '模拟就绪', error: '模拟异常', disabled: '禁用' };
export interface ProtocolConnectionManagerProps { session: W3DSession; runtime: W3DRuntime | null; onClose(): void; onPublicSources(): void }

export function ProtocolConnectionManager({ session, runtime, onClose, onPublicSources }: ProtocolConnectionManagerProps) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), manager = runtime?.getProtocolConnections(), states = useSyncExternalStore(manager?.subscribe || idle, manager?.getSnapshot || noStates);
    const root = asRecord(snapshot.document.dataSourceConfig), rows = protocolConnections(root), [editing, setEditing] = useState<{ source?: Config; expected: unknown } | null>(null), [remove, setRemove] = useState<{ source: Config; expected: unknown } | null>(null), [error, setError] = useState(''), [result, setResult] = useState('');
    const run = (action: () => void) => { try { action(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '连接操作失败'); } };
    const execute = (kind: 'test' | 'collect', selected = rows) => {
        if (!manager) return;
        let completed = 0, updated = 0; const errors: string[] = [];
        for (const source of selected) { try { if (kind === 'test') { const state = manager.test(String(source.id)); if (state.lastError) errors.push(`${String(source.name || source.id)}：${state.lastError}`); else completed++; }
            else { updated += manager.collect(String(source.id)).updatedCount; completed++; } } catch (reason) { errors.push(`${String(source.name || source.id)}：${reason instanceof Error ? reason.message : '操作失败'}`); } }
        setResult(kind === 'test' ? `已完成 ${completed}/${selected.length} 个模拟测试` : `已完成 ${completed}/${selected.length} 个模拟采样，更新 ${updated} 次运行变量`); setError(errors.join('；'));
    };
    const tags = (source: Config): Config[] => (Array.isArray(source.tags) ? source.tags : []).map(asRecord);
    return <><Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="工业连接管理" description="当前为本地模拟，测试和采样不会连接设备；采样只更新当前运行变量。" className="w3dr-protocol-manager">
        <div className="w3dr-device-actions"><Badge>连接数 {rows.length}</Badge><Badge>模拟就绪 {states.filter(state => state.status === 'online').length}</Badge><Badge>已映射点位 {rows.reduce((total, row) => total + tags(row).filter(tag => tag.variableName).length, 0)}</Badge><Badge>变量 {session.availableVariables().length} · 协议 {protocolOptions.length}</Badge></div>
        <div className="w3dr-device-actions"><Button size="sm" onClick={onPublicSources}>公共接口</Button><Button size="sm" variant="primary" onClick={() => setEditing({ expected: snapshot.document.dataSourceConfig })}>新增连接</Button><Button size="sm" disabled={!manager || !rows.length} onClick={() => execute('test')}>测试全部</Button><Button size="sm" disabled={!manager || !rows.some(row => row.enabled !== false)} onClick={() => execute('collect', rows.filter(row => row.enabled !== false))}>采集全部</Button></div>
        {error && <p role="alert" className="w3dr-error">{error}</p>}{result && <p role="status" className="w3dr-property-message">{result}</p>}
        <div className="w3dr-protocol-list">{!rows.length ? <EmptyState title="暂无工业连接" description="先创建协议配置，再将点位映射到已有变量。" /> : rows.map((source, index) => { const state = states.find(item => item.id === String(source.id)); return <article key={String(source.id || index)} className="w3dr-protocol-card"><header><h3>{String(source.name || '未命名连接')}</h3><Badge>{protocolOptions.find(option => option.value === source.protocol)?.label || String(source.protocol)}</Badge><Badge tone={state?.status === 'error' ? 'danger' : state?.status === 'online' ? 'success' : 'neutral'}>{state ? statusLabel[state.status] : source.enabled === false ? '禁用' : '待模拟测试'}</Badge></header>
            <p className="w3dr-public-data-address">{String(source.endpoint || '未配置连接地址')}</p>{Boolean(source.description) && <p>{String(source.description)}</p>}
            <p className="w3dr-property-message">轮询 {String(source.pollingMs ?? 1000)} ms · 点位 {tags(source).length} · 映射变量 {tags(source).filter(tag => tag.variableName).length} · 最近模拟测试 {date(state?.lastTestAt)}</p>
            <p className="w3dr-property-message">模拟延迟 {state?.lastLatencyMs ?? '--'} ms · 最近模拟采样 {date(state?.lastCollectedAt)} · 更新变量 {state?.lastCollectionCount ?? 0}</p>{state?.lastError && <p className="w3dr-error">{state.lastError}</p>}
            <div className="w3dr-device-actions"><Button size="sm" disabled={!manager} onClick={() => execute('test', [source])}>测试连接</Button><Button size="sm" disabled={!manager || source.enabled === false} onClick={() => execute('collect', [source])}>采样连接</Button><Button size="sm" onClick={() => setEditing({ source, expected: snapshot.document.dataSourceConfig })}>编辑连接</Button>
                <Button size="sm" onClick={() => run(() => { session.execute({ type: 'update_data_source_config', expectedConfig: snapshot.document.dataSourceConfig, config: { ...root, protocolConnections: rows.map(row => row === source ? { ...row, enabled: row.enabled === false } : row) } }); })}>{source.enabled === false ? '启用连接' : '停用连接'}</Button>
                <Button size="sm" variant="danger" onClick={() => setRemove({ source, expected: snapshot.document.dataSourceConfig })}>删除连接</Button></div>
            <div className="w3dr-protocol-table"><table><thead><tr><th>点位</th><th>地址</th><th>类型</th><th>绑定变量</th></tr></thead><tbody>{tags(source).map((tag, n) => <tr key={String(tag.id || n)}><td>{String(tag.name || '')}</td><td>{String(tag.address || '-')}</td><td>{String(tag.dataType || 'number')}</td><td>{String(tag.variableName || '未映射')}</td></tr>)}</tbody></table></div>
        </article>; })}</div><div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭工业连接管理</Button></div>
    </DialogContent></Dialog>{editing && <ProtocolConnectionForm initial={editing.source} expectedConfig={editing.expected} session={session} onClose={() => setEditing(null)} />}
        <Dialog open={remove !== null} onOpenChange={open => { if (!open) setRemove(null); }}><DialogContent title="删除工业连接" description="保留变量与组件绑定，连接配置可通过一次撤销恢复。"><p>确定删除“{String(remove?.source.name || '')}”？</p>{error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={() => setRemove(null)}>取消删除连接</Button><Button variant="danger" onClick={() => run(() => { if (!remove) return; const prior = asRecord(remove.expected); session.execute({ type: 'update_data_source_config', expectedConfig: remove.expected, config: { ...prior, protocolConnections: protocolConnections(prior).filter(row => row.id !== remove.source.id) } }); setRemove(null); })}>确认删除工业连接</Button></div></DialogContent></Dialog>
    </>;
}
