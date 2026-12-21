import { useEffect, useState, useSyncExternalStore } from 'react';
import { Box, Check, Eye, EyeOff, LocateFixed, Undo2 } from 'lucide-react';
import { Button, Spinner } from '@w3d/ui';
import { generating, type ModelTask, type useModeling } from './modeling';
import './model-cards.css';

type Props = { model: ReturnType<typeof useModeling>; blocked: boolean; focus: () => void };
const idle = () => () => {};
const empty = () => undefined;
export function ModelCards({ model, blocked, focus }: Props) {
    const placement = model.tasks.length ? model.placement : undefined;
    useSyncExternalStore(placement?.subscribe ?? idle, placement?.snapshot ?? empty);
    const { endPreview } = model;
    useEffect(() => {
        if (blocked) endPreview();
        return endPreview;
    }, [blocked, endPreview]);
    return <>{model.tasks.map(task => <ModelCard key={task.id} task={task} model={model} blocked={blocked} focus={focus} />)}</>;
}

function ModelCard({ task, model, blocked, focus }: Props & { task: ModelTask }) {
    const [dismissed, setDismissed] = useState(false);
    const { placement, busy, act, catalog } = model;
    const target = placement?.inspect(task), present = Boolean(target?.existing && !target.modified);
    const [readiness, setReadiness] = useState<'loaded' | 'failed'>();
    // 加载回执属于当时的编辑器实例。重开会话后需向当前画布核实。
    useEffect(() => {
        setReadiness(undefined);
        if (!placement || !target?.existing || !present || busy || blocked || task.placement !== 'loaded') return;
        const controller = new AbortController();
        void placement.waitForLoad(target.id, controller.signal).then(() => {
            if (!controller.signal.aborted) setReadiness('loaded');
        }, () => { if (!controller.signal.aborted) setReadiness('failed'); });
        return () => controller.abort();
    }, [placement?.subscribe, target?.existing, task.placement, present, busy, blocked]);
    const ready = task.phase === 'ready', pending = ready && !target?.existing;
    const stale = target?.stale || model.conflict === task.id;
    const preview = model.preview?.id === task.id ? model.preview : null;
    const issue = model.issue?.id === task.id ? model.issue.message : '';
    const progress = model.stage?.id === task.id ? model.stage.text :
        generating(task) ? task.phase === 'planning' ? '正在生成建模配方' : 'Blender 正在生成模型与预览' : '';
    const needsRetry = present && (task.placement !== 'loaded' || readiness === 'failed');
    const title = task.asset?.name || task.name || 'Blender 建模';
    const editable = !blocked && ready && !dismissed;
    const panelTitle = present ? '已添加' : target?.modified ? '模型已变化' : task.placement === 'undone' ? '已撤销添加' :
        pending ? dismissed ? '暂不添加' : task.placement ? '当前场景未找到模型' : '待确认' : task.phase === 'failed' ? '生成失败' : task.phase === 'cancelled' ? '已停止' : '生成中';
    return <article className="agent-placement" data-active={Boolean(progress) || undefined} aria-label="Blender 建模任务">
        <p className="agent-placement-request">{task.prompt}</p>
        <section>
            <header>
                {present ? <Check size={16} /> : <Box size={16} />}
                <strong>{panelTitle}</strong>
                {present && <small role="status">{target?.before.saveState === 'saved' ? '项目已保存' :
                    target?.before.saving ? '正在保存' : '场景有未保存的修改'}</small>}
            </header>
            <div className="agent-placement-summary">
                {task.preview && <img loading="lazy" src={task.preview} alt={title + '的 Blender 渲染预览'} />}
                <div>
                    <strong>{title}</strong>
                    <small>{ready ? '1 个模型 · ' : ''}{target?.before.document.name || '当前三维场景'}</small>
                    {pending && !stale && target && <small>落点 · {target.anchor}，底面居中</small>}
                    {task.asset && !present && <small>已保存到项目模型库</small>}
                </div>
            </div>
            {task.skills.length > 0 && <small>Blender MCP · {task.skills.map(skill => skill.name).join(' · ')}</small>}
            {progress && <div className="agent-placement-progress" role="status"><Spinner />{progress}…</div>}
            {task.message && <p role="status">{task.message}</p>}
            {issue && <p className="agent-placement-error" role="alert">{issue}</p>}
            {target?.modified && <p>原组件的模型资源已变化，请在场景树中核对。</p>}
            {editable && pending && !progress && <>
                {stale ? !issue && <p>需要重新核对场景。将以当前选中对象的位置为落点，未选中时使用场景原点。</p> :
                    <p>{preview && <span role="status">{preview.loading ? '正在加载预览…' : '半透明预览，尚未写入。'}</span>}
                        确认后{!task.asset && '将模型存入项目库，'}添加 1 个模型并保存整个场景{target?.before.dirty && '，包括其他未保存的修改'}。</p>}
            </>}
            {editable && present && !progress && <p>{needsRetry ? '模型加载尚未确认。' : readiness === 'loaded' ? '模型已加载。' : '正在核对模型加载状态。'}撤销会移除这个模型并保存整个场景，保留项目库中的文件。</p>}
            {!blocked && <div className="react-agent-actions">
                {generating(task) && <Button size="sm" disabled={busy} onClick={() => void act(task, 'cancel')}>停止生成</Button>}
                {(task.phase === 'failed' || task.phase === 'cancelled') && <Button size="sm" disabled={busy} onClick={() => { model.retry(task); focus(); }}>重新编辑需求</Button>}
                {ready && dismissed && <Button size="sm" disabled={busy} onClick={() => setDismissed(false)}>查看模型</Button>}
                {editable && <>
                    {present && placement?.locate && <Button size="sm" disabled={busy} onClick={() => model.locate(task)}><LocateFixed size={14} />定位</Button>}
                    {!catalog?.enabled ? <Button size="sm" disabled={busy} onClick={() => void model.enable()}>启用 Blender</Button> : <>
                        {pending && !stale && catalog.placementPreview && placement?.preview &&
                            <Button size="sm" variant="ghost" aria-pressed={Boolean(preview)} disabled={busy} onClick={() => void model.togglePreview(task)}>
                                {preview ? <EyeOff size={14} /> : <Eye size={14} />}{preview ? '隐藏预览' : '预览落点'}
                            </Button>}
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { model.refine(task); focus(); }}>继续调整</Button>
                        {!task.asset && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(task, 'save')}>仅存入模型库</Button>}
                        {present && <Button size="sm" disabled={busy} onClick={() => void act(task, 'undo')}><Undo2 size={14} />撤销添加</Button>}
                        {needsRetry && <Button size="sm" variant="primary" disabled={busy} onClick={() => void act(task, 'retry')}>重试加载</Button>}
                        {pending && <div className="agent-placement-confirm">
                            <Button size="sm" disabled={busy} onClick={() => { if (preview) model.endPreview(); setDismissed(true); }}>暂不添加</Button>
                            <Button size="sm" variant="primary" disabled={busy || Boolean(preview?.loading)} onClick={() => void act(task, stale ? 'check' : 'place')}>
                                {stale ? '核对当前场景' : '确认添加'}
                            </Button>
                        </div>}
                    </>}
                </>}
            </div>}
        </section>
    </article>;
}
