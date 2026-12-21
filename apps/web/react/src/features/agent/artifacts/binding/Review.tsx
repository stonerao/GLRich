import { useState, useSyncExternalStore } from 'react';
import { Button, FieldRow, Input, Spinner, Switch } from '@w3d/ui';
import { TemplateBindings } from '../../../../editors/screen/data/template/Bindings';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { BindingArtifact } from '@w3d/agent-react/core/types';
import type { AgentDataBindingDraft } from '@w3d/agent-react/artifacts/binding/schema';
import '../../../../editors/screen/data/styles.css';

export function BindingDraftReview({ artifact, client }: { artifact: BindingArtifact; client: AgentClient }) {
    const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot);
    const [form, setForm] = useState<AgentDataBindingDraft>(() => structuredClone(artifact.envelope.draft)), [learn, setLearn] = useState(false);
    const [error, setError] = useState(''), [preview, setPreview] = useState<string | null>(null), [previewing, setPreviewing] = useState(false);
    const busy = snapshot.applyingArtifact || snapshot.executing || snapshot.submitting;
    const change = (patch: Partial<AgentDataBindingDraft>) => { setForm(value => ({ ...value, ...patch })); setPreview(null); };
    if (artifact.dismissed) return <p className="muted">数据绑定草稿已关闭。</p>;
    if (artifact.savedId) return <div role="status"><p>数据绑定已应用并保存，可在编辑器中撤销。工程版本 {artifact.savedId}。</p>
        {artifact.learned ? <p>已学习 {artifact.learned} 条确认的匹配。</p> : null}{artifact.learningFailed && <p className="muted">绑定已保存，学习样本未保存成功。</p>}</div>;
    return <section className="react-agent-artifact" aria-label="组件数据绑定草稿"><h3>数据绑定 · {artifact.envelope.target.componentName}</h3>
        <p className="muted">未应用 · {Math.round(form.confidence * 100)}% 置信度 · {form.source === 'ai' ? 'AI 草稿' : '本地规则'}</p>
        <p>确认字段对应关系后应用到当前组件；保存成功后可整体撤销。</p>
        {artifact.envelope.target.componentType === 'KLine' && <p className="muted">如果绑定修改了来源或数据处理，K 线的来源周期会重置，应用后请重新确认。</p>}
        {form.reason && <p className="muted">{form.reason}</p>}
        <FieldRow label="数据源路径"><Input aria-label="草稿数据源路径" value={form.sourcePath} disabled={busy} placeholder="默认使用当前数据第一条" onChange={event => change({ sourcePath: event.target.value })} /></FieldRow>
        <p className="muted">已匹配 {form.bindings.filter(item => item.source).length} / {form.bindings.length} 项</p>
        <TemplateBindings bindings={form.bindings} sources={form.sourceFields} disabled={busy} change={bindings => change({ bindings })} />
        {form.warnings.map((warning, index) => <p className="muted" key={index}>{warning}</p>)}
        <Button size="sm" variant="secondary" disabled={busy || previewing} onClick={() => {
            setPreviewing(true); setError(''); void client.previewBinding(form).then(result => setPreview(JSON.stringify(result, null, 2) ?? 'null')).catch(reason => setError(reason instanceof Error ? reason.message : '预览失败')).finally(() => setPreviewing(false));
        }}>{previewing && <Spinner />}预览绑定结果</Button>
        {preview !== null && <details open><summary>当前来源的实际转换结果{preview.length > 12000 ? '（截取显示）' : ''}</summary><pre className="react-agent-binding-preview">{preview.slice(0, 12000)}</pre></details>}
        <FieldRow label="学习确认的匹配"><Switch aria-label="应用后学习匹配" checked={learn} disabled={busy} onCheckedChange={setLearn} /></FieldRow>
        {artifact.uncertainWrite && <p role="alert" className="form-error">上次保存结果未确认。请刷新页面核对后重新生成草稿，当前草稿不会重复应用。</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => client.dismissArtifact()}>关闭草稿</Button>
            <Button size="sm" variant="primary" disabled={busy || Boolean(artifact.uncertainWrite)} onClick={() => {
                setError(''); void client.applyBinding(form, learn).catch(reason => setError(reason instanceof Error ? reason.message : '应用失败'));
            }}>{snapshot.applyingArtifact && <Spinner />}确认应用并保存</Button></div>
    </section>;
}
