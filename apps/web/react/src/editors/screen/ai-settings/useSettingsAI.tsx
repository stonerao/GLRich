import { useEffect, useId, useRef, useState } from 'react';
import { findComponentById, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, Textarea } from '@w3d/ui';
import { Sparkles } from 'lucide-react';
import { readToken, requestData } from '../../../api/client';
import { useAgent } from '../../../features/agent/Provider';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { ClarificationForm } from '../../../features/agent/messages/Clarification';
import type { AgentClarification } from '@w3d/contracts/schemas';
import { applyDraftChanges, draftChanges, type DraftChange, type SettingChange, type SettingField } from './model';
import './style.css';

interface Options {
    component: ScreenComponent;
    session: ScreenSession;
    area: string;
    draft: DataRecord;
    update(draft: DataRecord): void;
    fields(draft: DataRecord, signal: AbortSignal): SettingField[] | Promise<SettingField[]>;
    disabled?: boolean;
    active?: boolean;
    initialOpen?: boolean;
    blockedReason?: string;
    revisionContext?: string;
    validate?(draft: DataRecord, changes: SettingChange[], signal: AbortSignal): void | Promise<void>;
}
interface Suggestion { message: string; changes: SettingChange[]; clarification?: AgentClarification }
type Target = NonNullable<AgentHost['pageTarget']>;
interface Owner { options: Options; target: Target; actor: string }
const display = (value: unknown) => value == null ? '未设置' : typeof value === 'boolean' ? value ? '开启' : '关闭' : String(value);
const componentKey = (component: ScreenComponent) => String(component.key || component.chartConfig?.key || '');

export function useSettingsAI(options: Options) {
    const agent = useAgent(), inputId = useId();
    const [open, show] = useState(options.initialOpen ?? false), [input, setInput] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [suggestion, setSuggestion] = useState<(Suggestion & { owner: Owner; fields: SettingField[]; patch: DraftChange[]; input: string }) | null>(null);
    const [applied, setApplied] = useState<{ owner: Owner; patch: DraftChange[] } | null>(null);
    const pending = useRef<AbortController | null>(null), latest = useRef(options);
    latest.current = options;
    useEffect(() => () => pending.current?.abort(), [options.component.id, options.session]);
    useEffect(() => {
        if (options.active !== false) return;
        pending.current?.abort();
        pending.current = null;
        show(false); setBusy(false); setInput(''); setSuggestion(null); setApplied(null); setError('');
    }, [options.active]);

    const verify = (captured: Options, target: Target | undefined, actor: string) => {
        const current = latest.current, activeTarget = agent?.host().pageTarget;
        if (!actor || readToken() !== actor || !target || activeTarget?.projectId !== target.projectId || activeTarget.pageUid !== target.pageUid ||
            activeTarget.editorInstanceId !== target.editorInstanceId || current.session !== captured.session || current.component.id !== captured.component.id) {
            throw Error('设置所属页面或登录身份已变化，请重新打开设置。');
        }
        if (current.revisionContext !== captured.revisionContext) throw Error('当前数据来源已变化，请重新生成修改建议。');
        const snapshot = current.session.getSnapshot();
        const component = findComponentById(snapshot.document, captured.component.id);
        if (!component || componentKey(component) !== componentKey(captured.component) ||
            current.active === false || current.disabled || snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw Error('当前组件不可编辑，请检查组件和页面状态。');
        if (current.blockedReason) throw Error(current.blockedReason);
    };
    const run = async (task: (context: { current: Options; target: Target; actor: string; signal: AbortSignal }) => Promise<void>) => {
        if (pending.current) return;
        const controller = new AbortController(), current = latest.current, target = agent?.host().pageTarget, actor = readToken();
        pending.current = controller; setBusy(true); setError('');
        try { verify(current, target, actor); await task({ current, target: target!, actor, signal: controller.signal }); }
        catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '组件设置 AI 请求失败'); }
        finally { if (pending.current === controller) { pending.current = null; setBusy(false); } }
    };
    const propose = (text: string) => run(async ({ current, target, actor, signal }) => {
        setSuggestion(null);
        const before = structuredClone(current.draft);
        const seen = new Set<string>();
        const fields = (await current.fields(before, signal)).filter(field => {
            if (seen.has(field.label)) return false;
            seen.add(field.label);
            return true;
        }).slice(0, 120);
        if (!fields.length) throw Error('当前设置暂无可由 AI 修改的字段。');
        verify(current, target, actor);
        const result = await requestData<Suggestion>('/agent/runs/component-settings', { method: 'post', signal, timeout: 120000, data: {
            projectId: target.projectId, pageUid: target.pageUid, componentType: componentKey(current.component),
            area: current.area, input: text, fields: fields.map(({ label, kind, current, choices }) => ({
                label, kind, current: typeof current === 'object' && current !== null ? undefined : display(current).slice(0, 120), choices,
            })),
        } });
        signal.throwIfAborted(); verify(current, target, actor);
        const next = structuredClone(before);
        for (const edit of result.changes) {
            const field = fields.find(item => item.label === edit.label);
            if (!field) throw Error('建议包含当前设置不可修改的字段。');
            field.write(next, edit.value);
        }
        const patch = draftChanges(before, next);
        applyDraftChanges(latest.current.draft, patch);
        setSuggestion({ ...result, owner: { options: current, target, actor }, fields, patch, input: text });
    });
    const stage = () => run(async ({ current, target, actor, signal }) => {
        if (!suggestion?.patch.length) return;
        verify(suggestion.owner.options, suggestion.owner.target, suggestion.owner.actor);
        const draft = applyDraftChanges(current.draft, suggestion.patch);
        await current.validate?.(draft, suggestion.changes, signal);
        signal.throwIfAborted(); verify(current, target, actor);
        const latestDraft = latest.current.draft;
        const after = applyDraftChanges(latestDraft, suggestion.patch);
        latest.current.update(after);
        setApplied({ owner: suggestion.owner, patch: draftChanges(latestDraft, after) }); setSuggestion(null);
    });
    const undo = () => run(async ({ current }) => {
        if (!applied) return;
        // AI 本身可能切换数据来源，撤销按当前来源身份及对应补丁进行校验。
        verify({ ...applied.owner.options, revisionContext: current.revisionContext }, applied.owner.target, applied.owner.actor);
        current.update(applyDraftChanges(current.draft, applied.patch, true));
        setApplied(null);
    });
    const toggle = () => {
        if (open) {
            pending.current?.abort(); pending.current = null; setBusy(false);
        }
        show(!open);
    };
    const clarify = (value: string) => {
        if (!suggestion || !value.trim()) return;
        const original = suggestion.input.slice(0, 3600);
        void propose((original + '\n补充要求：' + value.trim()).slice(0, 4000));
    };
    return {
        action: <Button type="button" size="sm" variant="secondary" aria-expanded={open} aria-controls={inputId} data-staged-draft-ignore
            disabled={options.disabled || !agent?.host().pageTarget} title={options.disabled ? '当前组件不可编辑' : undefined} onClick={toggle}>
            <Sparkles size={15} aria-hidden="true" />AI 修改
        </Button>,
        hasChanges: Boolean(applied),
        panel: open && <section className="screen-settings-ai" id={inputId} aria-label="AI 修改当前组件" data-staged-draft-ignore>
            <Textarea autoFocus aria-label="描述要修改的设置" placeholder="描述要修改的设置，例如：隐藏图例，标题改为设备概览" value={input} maxLength={3600}
                rows={2} onChange={event => setInput(event.target.value)} onKeyDown={event => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!busy && input.trim()) void propose(input.trim()); }
                }} />
            <div className="screen-settings-ai-actions">
                <Button type="button" size="sm" loading={busy} disabled={!input.trim() || Boolean(options.blockedReason) || options.disabled} onClick={() => void propose(input.trim())}>生成修改建议</Button>
                {busy && <Button type="button" size="sm" variant="ghost" onClick={() => pending.current?.abort()}>停止</Button>}
                {applied && <Button type="button" size="sm" variant="ghost" disabled={busy || options.disabled} onClick={() => void undo()}>撤销本次 AI 修改</Button>}
            </div>
            {applied && <p className="muted" role="status">已应用到设置暂存，可预览后确认。</p>}
            {(options.blockedReason || error) && <p className="form-error" role="alert">{options.blockedReason || error}</p>}
            {suggestion?.clarification ? <ClarificationForm question={suggestion.clarification} disabled={busy || options.disabled === true || Boolean(options.blockedReason)}
                onAnswer={answer => clarify(answer.option || answer.detail || '')} /> : suggestion && <div>
                {!suggestion.patch.length && <p role="status">{suggestion.message || '没有需要应用的修改'}</p>}
                {Boolean(suggestion.patch.length) && <><ul aria-label="建议修改字段">{suggestion.changes.map(change => <li key={change.label}>
                    <strong>{change.label}</strong><span>{display(suggestion.fields.find(field => field.label === change.label)?.current)} → {display(change.value)}</span>
                </li>)}</ul>
                    <Button type="button" size="sm" disabled={busy || Boolean(options.blockedReason) || options.disabled} onClick={() => void stage()}>应用到设置</Button>
                </>}
            </div>}
        </section>,
    };
}
