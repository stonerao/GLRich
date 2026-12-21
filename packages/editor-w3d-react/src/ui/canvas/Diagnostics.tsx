import { useSyncExternalStore } from 'react';
import { Badge, Button, EmptyState } from '@w3d/ui';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { CanvasDiagnostics } from '../../runtime/canvas/diagnostics.js';
import type { W3DSnapshot } from '../../core/index.js';
import type { SceneLoadStatus } from '../scene/status.js';

const number = (value: number | null | undefined) => value === null || value === undefined ? '—' : value.toLocaleString('zh-CN');
const time = (value?: string | number) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleTimeString('zh-CN', { hour12: false }) : '未更新';
const renderFields = [['fps', 'FPS'], ['drawCalls', 'Draw Calls'], ['triangles', '三角面'], ['points', '点'], ['lines', '线'], ['geometries', '几何体'], ['textures', '纹理'], ['programs', '着色程序'], ['objectCount', '场景对象'], ['meshCount', 'Mesh'], ['lightCount', '灯光']] as const;
const alarmTypes: Record<string, string> = { triggered: '触发', updated: '重复触发', acknowledged: '已确认', cleared: '已清除', recovered: '已恢复', deleted: '已删除' };

export function DiagnosticsPanel({ runtime, stats, snapshot, status }: { runtime: W3DRuntime; stats: CanvasDiagnostics | null; snapshot: W3DSnapshot; status: SceneLoadStatus }) {
    const diagnostics = runtime.getDiagnostics(), logs = useSyncExternalStore(diagnostics.subscribe, diagnostics.getSnapshot);
    const requestErrors = logs.requests.filter(row => row.status === 'error').length, alarmErrors = logs.alarms.filter(row => row.level === 'error').length;
    return <section className="w3dr-runtime-diagnostics" aria-label="运行诊断">
        <header><h3>运行诊断</h3><div className="w3dr-device-actions"><Button size="sm" variant="ghost" onClick={diagnostics.clearRequests}>清空请求</Button><Button size="sm" variant="ghost" onClick={diagnostics.clearAlarms}>清空告警</Button></div></header>
        <h4>渲染指标</h4><dl className="w3dr-canvas-metrics">{renderFields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{number(stats?.render[key])}</dd></div>)}</dl>
        <h4>场景状态</h4><dl className="w3dr-model-summary"><div><dt>已初始化</dt><dd>{stats?.scene.initialized ? '是' : '否'}</dd></div><div><dt>加载中</dt><dd>{status.loading ? '是' : '否'}</dd></div><div><dt>组件数</dt><dd>{snapshot.document.components.length}</dd></div><div><dt>当前选中</dt><dd>{stats?.scene.selectedComponentName || stats?.scene.selectedComponentId || '无'}</dd></div><div><dt>活跃告警</dt><dd>{number(stats?.scene.activeAlarmCount)}</dd></div><div><dt>最后更新</dt><dd>{time(stats?.updatedAt)}</dd></div></dl>
        {(status.error || stats?.scene.error) && <p role="alert" className="w3dr-error">{status.error || stats?.scene.error}</p>}
        <section aria-label="最近数据请求"><header><h4>最近数据请求</h4><Badge tone={requestErrors ? 'danger' : 'neutral'}>{logs.requests.length} 条</Badge></header>
            {!logs.requests.length ? <EmptyState title="暂无数据请求记录" /> : <ol>{logs.requests.map(row => <li key={row.id} data-status={row.status}><header><Badge tone={row.status === 'error' ? 'danger' : row.status === 'success' ? 'success' : 'neutral'}>{row.status}</Badge><span>{row.mode} · {row.target || '—'}</span><time>{time(row.timestamp)}</time></header><p>{row.method || 'request'} · {row.durationMs} ms</p><p>{row.summary || '—'}</p></li>)}</ol>}
        </section>
        <section aria-label="最近告警事件"><header><h4>最近告警事件</h4><Badge tone={alarmErrors ? 'danger' : 'neutral'}>{logs.alarms.length} 条</Badge></header>
            {!logs.alarms.length ? <EmptyState title="暂无告警事件记录" /> : <ol>{logs.alarms.map(row => <li key={row.id}><header><Badge tone={row.level === 'error' ? 'danger' : row.level === 'warning' ? 'warning' : 'neutral'}>{alarmTypes[row.type] || row.type}</Badge><span>{row.ruleName || row.ruleId || '未命名规则'}</span><time>{time(row.timestamp)}</time></header><p>{row.message || '—'}</p></li>)}</ol>}
        </section>
    </section>;
}
