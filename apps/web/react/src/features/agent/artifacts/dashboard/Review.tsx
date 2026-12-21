import { useEffect, useState, useSyncExternalStore } from 'react';
import { Accordion, Button, Dialog, DialogContent, FieldRow, RadioGroup, SearchSelect, Select, Spinner, Switch, Textarea } from '@w3d/ui';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentHost, DashboardArtifact, DashboardDesignArtifact } from '@w3d/agent-react/core/types';
import type { AgentDashboardDraft } from '@w3d/agent-react/artifacts/dashboard/schema';
import type { DashboardSelection, PreparedDashboard } from './prepare';
import { DashboardPreview } from './Preview';
import './style.css';

const archetypes: Record<string, string> = { 'energy-twin': '三维能耗管理', 'equipment-monitoring': '二维设备监控', 'regional-governance': '三维区域治理', 'gis-command': '指挥态势', generic: '生产驾驶舱' };
const themes: Record<string, string> = { 'bi-light': '浅色 BI', 'industrial-blue': '深蓝工业', 'command-teal': '黑青绿指挥', 'ocean-industrial': '海洋工业风', 'central-center': '中心大屏风', 'minimal-industrial': '简约工业风' };
const densities: Record<string, string> = { comfortable: '宽松', balanced: '均衡', dense: '紧凑' };

function DashboardLayoutSketch({ draft }: { draft: AgentDashboardDraft }) {
    return <span className="react-agent-dashboard-sketch" role="img" aria-label="版式示意" style={{ aspectRatio: draft.canvas.width + '/' + draft.canvas.height, width: 'min(100%, ' + 88 * draft.canvas.width / draft.canvas.height + 'px)' }}>
        {draft.components.filter(component => component.componentType !== 'W3DEditor').map(component => <span key={component.key} style={{
            left: component.attr.x / draft.canvas.width * 100 + '%', top: component.attr.y / draft.canvas.height * 100 + '%',
            width: component.attr.w / draft.canvas.width * 100 + '%', height: component.attr.h / draft.canvas.height * 100 + '%'
        }} />)}
    </span>;
}

export function DashboardReview({ artifact, client, modelId, pageTarget, disabled = false }: { artifact: DashboardArtifact | DashboardDesignArtifact; client: AgentClient; modelId?: string; pageTarget?: AgentHost['pageTarget']; disabled?: boolean }) {
    const snapshot = useSyncExternalStore(client.subscribe, client.getSnapshot), design = artifact.kind === 'dashboard-design' ? artifact.design : null;
    const saved = client.dashboardReview(artifact.key);
    const [selection, setSelection] = useState<DashboardSelection>(() => saved?.selection || { dataMode: artifact.kind === 'dashboard' ? artifact.envelope.draft.defaultDataMode : artifact.design.brief.dataMode, ...(design?.candidates[0] ? { candidateKey: design.candidates[0].key } : {}) });
    const [answers, setAnswers] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(design?.questions.map(question => [question.key, question.defaultValue]) || []), ...design?.brief.answers, ...saved?.answers }));
    const [candidateCount, setCandidateCount] = useState<2 | 3>(design?.brief.candidateCount || 2);
    const [history, setHistory] = useState<{ rounds: DashboardDesignArtifact[]; loading: boolean; error: string }>({ rounds: [], loading: false, error: '' });
    const [historyRetry, setHistoryRetry] = useState(0), [roundKey, setRoundKey] = useState('current');
    const [historySelection, setHistorySelection] = useState<DashboardSelection>(() => ({ dataMode: selection.dataMode }));
    const [preparation, setPreparation] = useState<{ key: string; value: PreparedDashboard } | null>(null);
    const [loading, setLoading] = useState(false), [ready, setReady] = useState(false), [expanded, setExpanded] = useState(false), [replaceCurrent, setReplaceCurrent] = useState(false), [error, setError] = useState('');
    const busy = snapshot.applyingArtifact || snapshot.executing || snapshot.submitting || snapshot.stopping || snapshot.approving || snapshot.restoring || snapshot.loadingExecution || snapshot.continuing || Boolean(snapshot.pending || snapshot.pendingContinuation);
    const historicalRound = history.rounds.find(round => round.key === roundKey), isHistory = Boolean(historicalRound);
    const shownDesign = historicalRound?.design || design, shownSelection = isHistory ? historySelection : selection;
    const setShownSelection = isHistory ? setHistorySelection : setSelection;
    const selectedCandidate = shownDesign?.candidates.find(candidate => candidate.key === shownSelection.candidateKey);
    const envelope = artifact.kind === 'dashboard' ? artifact.envelope : selectedCandidate?.envelope;
    const draftTarget = artifact.kind === 'dashboard' ? artifact.envelope.target : artifact.design.target;
    const onTargetPage = pageTarget?.projectId === draftTarget.projectId && pageTarget?.pageUid === draftTarget.pageUid && (!artifact.editorInstanceId || pageTarget?.editorInstanceId === artifact.editorInstanceId);
    const available = onTargetPage && !disabled;
    const canvas = envelope?.draft.canvas || draftTarget.canvas, baseCanvas = envelope?.target.baseCanvas || draftTarget.baseCanvas;
    const changesCanvas = canvas && baseCanvas && (canvas.width !== baseCanvas.width || canvas.height !== baseCanvas.height);
    const sceneDesign = shownDesign?.brief.intent === 'scene';
    const previewKey = JSON.stringify([artifact.key, historicalRound?.key || 'current', shownSelection.dataMode, shownSelection.candidateKey, pageTarget?.projectId, pageTarget?.pageUid, pageTarget?.editorInstanceId, available]);
    const prepared = preparation?.key === previewKey ? preparation.value : null;
    const questions = shownDesign?.phase === 'questions';
    const subject = sceneDesign ? '场景' : '页面';
    const heading = design ? (questions ? '先核对' + subject + '需求' : '选择' + subject + '方案') : '当前页驾驶舱草稿';
    useEffect(() => { client.saveDashboardReview(artifact.key, selection, answers); }, [client, artifact.key, selection, answers]);
    useEffect(() => {
        if (!design?.parentRunId || artifact.savedId || artifact.dismissed) return;
        const controller = new AbortController();
        setRoundKey('current'); setHistory(current => ({ ...current, loading: true, error: '' }));
        void client.loadDashboardHistory(controller.signal).then(rounds => {
            if (!controller.signal.aborted) setHistory({ rounds, loading: false, error: '' });
        }).catch(reason => {
            if (!controller.signal.aborted) setHistory(current => ({ ...current, loading: false, error: reason instanceof Error ? reason.message : '历史轮次读取失败' }));
        });
        return () => controller.abort();
    }, [client, artifact.key, artifact.savedId, artifact.dismissed, historyRetry]);
    useEffect(() => {
        if (!available) { setLoading(false); setError(''); setReady(false); setExpanded(false); return; }
        if (!envelope) { setLoading(false); setError(''); return; }
        if (artifact.savedId || artifact.dismissed) { setLoading(false); return; }
        const controller = new AbortController(); setLoading(true); setError(''); setPreparation(null); setReady(false);
        void client.prepareDashboard(shownSelection, controller.signal, historicalRound?.key).then(value => { if (!controller.signal.aborted) setPreparation({ key: previewKey, value }); })
            .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '预览失败'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [client, artifact.key, artifact.savedId, artifact.dismissed, previewKey]);
    if (artifact.dismissed) return <p className="muted">页面草稿已关闭。</p>;
    if (artifact.savedId) return <section className="react-agent-artifact" aria-label="页面生成结果"><h3>{artifact.undone ? '本次生成已撤销并保存' : '页面已应用并保存'}</h3><p>工程版本 r{artifact.savedId}，可在编辑器中继续调整。</p>
        {artifact.uncertainWrite && <p className="form-error" role="alert">保存回执未确认，请刷新核对；不会重复写入。</p>}
        {!onTargetPage && <p className="muted" role="status">请返回方案所属页面和分辨率档案。</p>}
        {prepared && !artifact.undone && <Button size="sm" disabled={busy || !available || Boolean(artifact.uncertainWrite)} onClick={() => { void client.undoDashboard(prepared, selection).catch(reason => setError(reason instanceof Error ? reason.message : '撤销失败')); }}>撤销本次生成并保存</Button>}
        {prepared && envelope?.draft.layoutReference && !artifact.undone && <Button size="sm" disabled={busy || !available || Boolean(artifact.approved) || Boolean(artifact.uncertainWrite)} onClick={() => { void client.approveDashboard(prepared).catch(reason => setError(reason instanceof Error ? reason.message : '布局样例未保存，请稍后重试')); }}>{artifact.approved ? '已纳入审核样例' : '确认效果并纳入样例'}</Button>}
        {error && <p className="form-error" role="alert">{error}</p>}</section>;
    const preview = prepared ? <DashboardPreview key={previewKey} prepared={prepared} onReady={setReady} /> : null;
    return <section className="react-agent-artifact react-agent-dashboard-review" aria-label={design ? '页面设计方案' : '驾驶舱草稿'}>
        <header className="react-agent-dashboard-heading"><h3>{isHistory ? '历史' + subject + '方案（只读）' : heading}</h3><Button size="sm" disabled={busy} onClick={() => client.dismissArtifact()}>关闭草稿</Button></header>
        {!onTargetPage && <p className="muted" role="status">请返回方案所属页面和分辨率档案。</p>}
        {canvas && <p className="muted">生成画布 {canvas.width} × {canvas.height} · {draftTarget.pageEmpty ? '空白页面' : sceneDesign ? '保留二维布局，应用场景功能' : '已有内容，应用时需确认替换'}</p>}
        {history.loading && <p role="status"><Spinner />正在读取历史轮次…</p>}
        {history.error && <p className="form-error" role="alert">{history.error}<Button size="sm" disabled={busy} onClick={() => setHistoryRetry(current => current + 1)}>重新读取历史轮次</Button></p>}
        {history.rounds.length > 0 && <FieldRow label="方案轮次"><Select label="页面方案轮次" value={historicalRound?.key || 'current'} disabled={busy || history.loading}
            options={[{ value: 'current', label: '当前轮次（可应用）' }, ...history.rounds.map((round, index) => ({ value: round.key, label: '历史轮次 ' + (index + 1) + '（只读）' }))]}
            onValueChange={value => {
                const round = history.rounds.find(item => item.key === value);
                if (round) setHistorySelection(current => ({ ...current, candidateKey: round.design.candidates[0]?.key }));
                setRoundKey(value); setExpanded(false);
            }} /></FieldRow>}
        <p className="muted">未应用{prepared ? ' · ' + prepared.componentCount + ' 个组件' : ''}{envelope ? ' · ' + envelope.draft.canvas.width + ' × ' + envelope.draft.canvas.height : ''}</p>
        <p>{shownDesign?.brief.summary || envelope?.draft.summary}</p>
        {!isHistory && design?.questions.map(question => {
            const Choice = question.options.length > 3 ? SearchSelect : RadioGroup<string>;
            return <FieldRow key={question.key} label={question.title + (question.required ? ' *' : '')}>{question.type === 'single' ? <Choice label={question.title} value={answers[question.key] || ''} options={question.options} disabled={busy} onValueChange={value => setAnswers(current => ({ ...current, [question.key]: value }))} /> : <Textarea aria-label={question.title} value={answers[question.key] || ''} rows={2} maxLength={2000} disabled={busy} onChange={event => setAnswers(current => ({ ...current, [question.key]: event.target.value }))} />}</FieldRow>;
        })}
        {shownDesign?.candidates.length ? <div className="react-agent-dashboard-candidates" aria-label="候选方案">{shownDesign.candidates.map(candidate => <Button key={candidate.key} variant={candidate.key === shownSelection.candidateKey ? 'primary' : 'secondary'} aria-pressed={candidate.key === shownSelection.candidateKey} disabled={busy} onClick={() => setShownSelection(current => ({ ...current, candidateKey: candidate.key }))}><span>{candidate.key} · {candidate.name}</span><DashboardLayoutSketch draft={candidate.envelope.draft} /><small>{sceneDesign ? candidate.reason : '版式示意'}</small></Button>)}</div> : null}
        {selectedCandidate && <p>{selectedCandidate.reason}</p>}
        <FieldRow label="数据模式"><RadioGroup<DashboardSelection['dataMode']> label="页面草稿数据模式" value={shownSelection.dataMode} disabled={busy} options={[{ value: 'pending', label: '保留已有数据，未匹配项待接入' }, { value: 'sample', label: '使用示例数据 SAMPLE' }]} onValueChange={value => setShownSelection(current => ({ ...current, dataMode: value }))} /></FieldRow>
        {!isHistory && design && <><FieldRow label="方案数量"><RadioGroup<2 | 3> label="页面方案数量" value={candidateCount} disabled={busy} options={[{ value: 2, label: '2 套方案' }, { value: 3, label: '3 套方案' }]} onValueChange={setCandidateCount} /></FieldRow><Button size="sm" disabled={busy || !available || answers.variation === 'locked' || design.questions.some(question => question.required && !answers[question.key]?.trim())} onClick={() => { setError(''); void client.continueDashboardDesign(answers, selection, candidateCount, modelId).catch(reason => setError(reason instanceof Error ? reason.message : '方案生成失败')); }}>{questions ? '生成页面方案' : '按当前选择重新生成方案'}</Button>
            {answers.variation === 'locked' && <p className="muted" role="status">已选择保留原版。允许重新排版后可生成多个方案。</p>}</>}
        {loading && <p role="status"><Spinner />正在准备真实组件…</p>}
        {!expanded && preview}
        {prepared && <Button size="sm" disabled={busy} onClick={() => setExpanded(true)}>放大真实预览</Button>}
        <Dialog open={expanded} onOpenChange={setExpanded}><DialogContent title="页面真实预览" description="预览使用与应用相同的组件、数据模式和页面配置。" className="react-agent-dashboard-dialog">{expanded && preview}</DialogContent></Dialog>
        {envelope && <><p className="muted">{[archetypes[envelope.draft.design.archetype], themes[envelope.draft.design.visualPreset], densities[envelope.draft.design.density], envelope.draft.period.label].filter(Boolean).join(' · ')}</p>
            {envelope.draft.layout === 'digital-twin' && envelope.draft.scene.source === 'empty' && <p className="muted" role="status">三维底座待配置，应用后可选择场景资源。</p>}
            {!isHistory && changesCanvas && <p className="muted" role="status">应用后画布将调整为 {canvas.width} × {canvas.height}。</p>}
            {envelope.draft.layoutReference && <p>布局参考：{envelope.draft.layoutReference.name} · v{envelope.draft.layoutReference.version}</p>}
            <div className="react-agent-dashboard-modules">{envelope.draft.modules.map(module => <span key={module.id}>{module.title}</span>)}</div>
            {envelope.draft.warnings.length > 0 && <Accordion items={[{ key: 'warnings', label: '生成说明', content: envelope.draft.warnings.map((warning, index) => <p key={index} className="muted">{warning}</p>) }]} />}
            {prepared?.detachedSceneSource && <p className="muted">应用配方后，此场景将转为独立快照；可在二维页面中继续编辑。</p>}
            {!isHistory && prepared?.replaceCurrentRequired && <FieldRow label="替换当前页面全部内容"><Switch aria-label="确认替换当前页面全部内容" checked={replaceCurrent} disabled={busy} onCheckedChange={setReplaceCurrent} /></FieldRow>}
        </>}
        {artifact.uncertainWrite && <p role="alert" className="form-error">上次页面保存结果未确认，请刷新核对后重新生成；当前草稿不会重复应用。</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <p className="muted" role="status">{isHistory ? '历史方案仅用于比较，返回当前轮次后可应用。' : '切换方案只更新预览。应用后可在右侧属性中编辑，并撤销本次生成。'}</p>
        {!isHistory && envelope && <div className="react-agent-actions">
            {design && <Button size="sm" disabled={busy || !available} onClick={() => {
                setError(''); void client.prepareDashboardRefinement(selection, candidateCount).catch(reason => setError(reason instanceof Error ? reason.message : '方案细化准备失败'));
            }}>继续调整，生成新方案</Button>}
            <Button size="sm" variant="primary" disabled={busy || !available || !prepared || !ready || Boolean(artifact.uncertainWrite) || prepared?.replaceCurrentRequired && !replaceCurrent} onClick={() => {
                if (!prepared) return; setError(''); void client.applyDashboard(prepared, selection, replaceCurrent).catch(reason => setError(reason instanceof Error ? reason.message : '应用失败'));
            }}>应用到当前页并保存</Button></div>}
    </section>;
}
