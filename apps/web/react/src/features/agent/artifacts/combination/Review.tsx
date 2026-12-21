import { useState, useSyncExternalStore } from 'react';
import { Badge, Button, Checkbox, FieldRow, Input, NumericField, Spinner } from '@w3d/ui';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { CombinationArtifact } from '@w3d/agent-react/core/types';
import type { CombinationAction } from '@w3d/agent-react/artifacts/combination/schema';
import './style.css';

export function CombinationDraftReview({ artifact, client, target, disabled }: { artifact: CombinationArtifact; client: AgentClient; target?: string; disabled?: boolean }) {
    const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot), [form, setForm] = useState(() => structuredClone(artifact.envelope.draft)), [error, setError] = useState('');
    const busy = snapshot.applyingArtifact || snapshot.executing || snapshot.submitting || snapshot.stopping || snapshot.approving || snapshot.restoring || snapshot.loadingExecution || snapshot.continuing || Boolean(snapshot.pending || snapshot.pendingContinuation);
    const onTarget = target === artifact.envelope.target.combinationId;
    const editAction = (index: number, update: (action: CombinationAction) => void) => setForm(before => { const next = structuredClone(before); update(next.actions[index]); return next; });
    if (artifact.dismissed) return <p className="muted">组件组合草稿已关闭。</p>;
    if (artifact.savedId) return <p role="status">组件组合已应用并保存为草稿，发布仍需明确操作。</p>;
    return <section className="react-agent-artifact react-agent-combination-review" aria-label="组件组合草稿"><header><div><h3>组件组合 · {artifact.envelope.target.combinationName}</h3><p className="muted">未应用 · {form.actions.length} 个组件</p></div><Badge tone={form.source === 'ai' ? 'success' : 'neutral'}>{form.source === 'ai' ? 'AI' : '本地规则'}</Badge></header>
        <p className="muted">确认应用时会再次校验组合指纹，保存失败时保留原画布。</p>
        {!onTarget && <p role="status" className="muted">请返回草稿对应的组件组合编辑器。</p>}
        <div className="react-agent-combination-sketch" role="img" aria-label="组合版式示意" style={{ aspectRatio: form.canvas.width + '/' + form.canvas.height }}>{form.actions.map((action, index) => <span key={index} title={action.params.name} style={{ left: action.params.attr.x / form.canvas.width * 100 + '%', top: action.params.attr.y / form.canvas.height * 100 + '%', width: Math.max(3, action.params.attr.w / form.canvas.width * 100) + '%', height: Math.max(6, action.params.attr.h / form.canvas.height * 100) + '%' }}>{index + 1}</span>)}</div>
        <label className="react-agent-combination-replace"><Checkbox checked={form.replaceCurrent} disabled={busy} onCheckedChange={checked => setForm(before => ({ ...before, replaceCurrent: checked === true }))} />替换当前组合内容</label>
        {form.actions.map((action, index) => <section className="react-agent-combination-action" key={index}><code>{action.params.componentType}</code>
            <FieldRow label="名称"><Input aria-label={'组件' + (index + 1) + '名称'} maxLength={160} value={action.params.name} disabled={busy} onChange={event => editAction(index, draft => { draft.params.name = event.target.value; })} /></FieldRow>
            <div className="react-agent-combination-rect">{(['x', 'y', 'w', 'h'] as const).map(key => <FieldRow key={key} label={key.toUpperCase()}><NumericField aria-label={'组件' + (index + 1) + ' ' + key.toUpperCase()} min={key === 'w' || key === 'h' ? 20 : 0} value={action.params.attr[key]} disabled={busy} onValueCommit={value => { if (value !== null) editAction(index, draft => { draft.params.attr[key] = value; }); }} /></FieldRow>)}</div>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => setForm(before => ({ ...before, actions: before.actions.filter((_, at) => at !== index) }))}>移除组件 {index + 1}</Button>
        </section>)}
        {form.warnings.map((warning, index) => <p key={index} className="muted">{warning}</p>)}<p>{form.summary}</p>
        {!form.actions.length && <p className="muted" role="status">请至少保留一个组件。</p>}
        {artifact.uncertainWrite && <p className="form-error" role="alert">组合保存回执未确认，请重新读取组合核对结果。</p>}{error && <p className="form-error" role="alert">{error}</p>}
        <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => client.dismissArtifact()}>关闭组合草稿</Button><Button size="sm" variant="primary" disabled={busy || disabled || !onTarget || !form.actions.length || Boolean(artifact.uncertainWrite)} onClick={() => { setError(''); void client.applyCombination(form).catch(reason => setError(reason instanceof Error ? reason.message : '组件组合应用失败')); }}>{snapshot.applyingArtifact && <Spinner />}确认应用并保存组合</Button></div>
    </section>;
}
