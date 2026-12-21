import { useState, useSyncExternalStore } from 'react';
import { Badge, Button, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { CustomArtifact } from '@w3d/agent-react/core/types';

export function CustomDraftReview({ artifact, client }: { artifact: CustomArtifact; client: AgentClient }) {
    const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot), [tab, setTab] = useState('script'), [error, setError] = useState(''), draft = artifact.envelope.draft;
    const migration = draft.mode === 'migrate-react';
    const busy = snapshot.applyingArtifact || snapshot.executing || snapshot.submitting;
    if (artifact.dismissed) return <p className="muted">自定义组件代码草稿已关闭。</p>;
    if (artifact.savedId) return <p role="status">{migration ? '已创建独立 React 组件草稿，原组件及已发布版本保留；发布新组件并替换画布引用后才会生效。' : '代码已保存为组件库草稿，编辑器已更新隔离预览。发布及同步画布实例仍需明确操作。'}</p>;
    return <section className="react-agent-artifact" aria-label="自定义组件代码草稿"><h3>自定义组件 · {artifact.envelope.target.componentName}</h3><Badge tone={draft.source === 'ai' ? 'success' : 'neutral'}>{draft.source === 'ai' ? 'AI 草稿' : '本地回退'}</Badge>
        <p className="muted">未执行 · 未保存 · 已通过服务端静态扫描</p><p>{migration ? '审核代码和未迁移行为后，可创建独立 React 草稿；原组件及已发布版本保留。' : '审核代码后确认保存；写入前核对编辑器源码和服务端版本，保存后才运行预览。'}</p>
        <p className="muted">Template {draft.analysis.metrics.templateBytes} B · Script {draft.analysis.metrics.scriptBytes} B · Style {draft.analysis.metrics.styleBytes} B · 总计 {draft.analysis.metrics.totalBytes} B</p>
        <Tabs value={tab} onValueChange={setTab}><TabsList aria-label="审核组件源码"><TabsTrigger value="template">Template</TabsTrigger><TabsTrigger value="script">Script</TabsTrigger><TabsTrigger value="style">Style</TabsTrigger><TabsTrigger value="manifest">Manifest</TabsTrigger></TabsList>{(['template', 'script', 'style', 'manifest'] as const).map(key => <TabsContent value={key} key={key}><pre className="react-agent-code-review">{key === 'manifest' ? JSON.stringify(draft.manifest, null, 2) : draft[key]}</pre></TabsContent>)}</Tabs>
        <p>{draft.summary}</p>{draft.warnings.map((warning, index) => <p className="muted" key={index}>{warning}</p>)}
        {artifact.uncertainWrite && <p className="form-error" role="alert">{migration ? '创建回执未确认，请到组件库核对 React 草稿。' : '保存回执未确认，请重新读取组件核对结果。'}</p>}{error && <p className="form-error" role="alert">{error}</p>}
        <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => client.dismissArtifact()}>关闭代码草稿</Button><Button size="sm" variant="primary" disabled={busy || artifact.uncertainWrite} onClick={() => { setError(''); void client.applyCustom().catch(reason => setError(reason instanceof Error ? reason.message : '组件保存失败')); }}>{snapshot.applyingArtifact && <Spinner />}{migration ? '确认创建 React 草稿' : '确认应用并保存组件草稿'}</Button></div>
    </section>;
}
