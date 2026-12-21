import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, FieldRow, Select, Spinner, Textarea } from '@w3d/ui';
import { W3DViewer, type W3DProject, type W3DViewerStatus } from '@w3d/editor-w3d-react';
import type { SceneDesignController } from './controller';

function Preview({ document, controller }: { document: W3DProject; controller: SceneDesignController }) {
    useEffect(() => () => controller.previewStatus(document, { loading: true, error: '' }), [controller, document]);
    const report = (status: W3DViewerStatus) => controller.previewStatus(document, status);
    return <div className="react-scene-design-preview" aria-label="场景方案真实预览"><W3DViewer projectData={document} eventsEnabled={false} industrialMode="sandbox" onStatus={report} /></div>;
}
export function SceneDesignReview({ controller }: { controller: SceneDesignController }) {
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot), design = state.design;
    const [answers, setAnswers] = useState<Record<string, string>>({}), [count, setCount] = useState<2 | 3>(3);
    useEffect(() => { if (design) { setAnswers(Object.fromEntries(design.questions.map(question => [question.key, design.brief.answers[question.key] || question.defaultValue]))); setCount(design.brief.candidateCount); } }, [design]);
    if (!design) return state.busy ? <p role="status"><Spinner />正在读取场景需求…</p> : null;
    const selected = design.candidates.find(candidate => candidate.key === state.selectedKey), ready = design.questions.every(question => !question.required || answers[question.key]?.trim());
    return <section className="react-agent-artifact react-scene-design" aria-label="场景方案审核">
        <strong>{design.phase === 'questions' ? '核对场景需求' : '选择场景功能方案'}</strong><p>{design.brief.summary}</p>
        {design.phase === 'questions' ? <>
            {design.questions.map(question => <FieldRow key={question.key} label={question.title}>{question.type === 'text' ? <Textarea aria-label={question.title} required={question.required} value={answers[question.key] || ''} disabled={state.busy} onChange={event => setAnswers(value => ({ ...value, [question.key]: event.target.value }))} /> : <Select label={question.title} value={answers[question.key] || ''} disabled={state.busy} options={question.options} placeholder="请选择" onValueChange={value => setAnswers(before => ({ ...before, [question.key]: value }))} />}</FieldRow>)}
            <Select label="方案数量" value={String(count)} disabled={state.busy} options={[{ value: '3', label: '3 套' }, { value: '2', label: '2 套' }]} onValueChange={value => setCount(value === '2' ? 2 : 3)} />
            <Button size="sm" variant="primary" disabled={state.busy || !ready} onClick={() => { void controller.generate(answers, count); }}>生成方案</Button>
        </> : <>
            <div className="react-scene-design-choices">{design.candidates.map(candidate => <Button key={candidate.key} size="sm" disabled={state.applied || state.applying} aria-pressed={candidate.key === state.selectedKey} onClick={() => { void controller.select(candidate.key); }}>{candidate.key} · {candidate.name}</Button>)}</div>
            <p>{selected?.reason}</p>{state.preview && <Preview key={state.selectedKey} document={state.preview} controller={controller} />}
            {selected?.envelope.draft.warnings.map(warning => <p key={warning} className="muted">{warning}</p>)}
            <div className="react-agent-actions"><Button size="sm" variant="primary" disabled={state.busy || !state.previewReady || state.applied} onClick={() => { void controller.apply(); }}>应用 {state.selectedKey} 方案</Button>{state.canUndo && <Button size="sm" disabled={state.busy} onClick={() => { void controller.undo(); }}>撤销本次场景生成</Button>}</div>
        </>}
        {state.busy && <p role="status"><Spinner />{state.applying ? '正在更新场景…' : '正在准备场景方案…'}</p>}
        {state.status && <p role="status">{state.status}</p>}{state.error && <p role="alert" className="form-error">{state.error}</p>}
    </section>;
}
