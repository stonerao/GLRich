import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Dialog, DialogContent, Textarea } from '@w3d/ui';
import { fieldPatch, mergeConfig, readPath, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { InspectorField } from './schema.js';

interface Field {
    label: string;
    kind: 'text' | 'boolean' | 'number' | 'color' | 'choice';
    current: string;
    choices?: string[];
}
interface Request { componentType: string; area: string; input: string; fields: Field[] }
interface Suggestion {
    message: string;
    changes: { label: string; value: string | number | boolean }[];
    clarification?: { question: string; options: string[]; inputLabel: string };
}
export interface SceneComponentSettingsAgent {
    identity(): string;
    suggest(request: Request, signal: AbortSignal): Promise<Suggestion>;
}
interface Editable { descriptor: InspectorField; field: Field; stored: unknown }
interface Change { field: Editable; value: unknown; label: string }
const view = (value: unknown) => value == null ? '未设置' : typeof value === 'boolean' ? value ? '开启' : '关闭' : String(value);

export function sceneAgentFields(component: W3DComponent, fields: InspectorField[]): Editable[] {
    const restricted = /(?:^|\.)(?:url|id|source|asset|script|code|callback|target|token|secret|password|position|rotation|scale)|(?:Url|Id|Uid|URL|ID|UID)$/u;
    const labels = new Set<string>();
    return fields.flatMap<Editable>(descriptor => {
        const { key, type, options } = descriptor;
        if (!/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)*$/u.test(key) || restricted.test(key) ||
            key.split('.').some(part => ['constructor', 'prototype', '__proto__'].includes(part))) return [];
        const kind = type === 'select' ? 'choice' : type === 'string' ? 'text' : type;
        if (kind !== 'text' && kind !== 'boolean' && kind !== 'number' && kind !== 'color' && kind !== 'choice') return [];
        if (kind === 'choice' && !options?.length) return [];
        const label = (descriptor.label || key).slice(0, 150);
        if (labels.has(label)) return [];
        labels.add(label);
        const stored = readPath(component.config, key), value = stored ?? descriptor.default;
        const choices = options?.map(option => option.label);
        return [{ descriptor, stored, field: { label, kind, current: view(options?.find(option => option.value === value)?.label ?? value).slice(0, 120), choices } }];
    }).slice(0, 100);
}

export function sceneAgentPatch(changes: Change[], current: W3DComponent): Config {
    let patch: Config = {};
    for (const change of changes) {
        const key = change.field.descriptor.key;
        if (!Object.is(readPath(current.config, key), change.field.stored)) throw Error('「' + change.field.field.label + '」已被修改，请重新生成建议。');
        patch = mergeConfig(patch, fieldPatch(key, change.value));
    }
    return patch;
}

function SceneSettingsDialog({ component, session, agent, descriptors, disabled, close }: {
    component: W3DComponent; session: W3DSession; agent: SceneComponentSettingsAgent; descriptors: InspectorField[]; disabled: boolean; close(): void;
}) {
    const [input, setInput] = useState(''), [detail, setDetail] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const [response, setResponse] = useState<{ result: Suggestion; changes: Change[]; input: string } | null>(null);
    const [actor] = useState(agent.identity);
    const pending = useRef<AbortController | null>(null);
    useEffect(() => () => pending.current?.abort(), []);
    const current = () => {
        const snapshot = session.getSnapshot(), value = snapshot.document.components.find(item => item.id === component.id);
        if (!actor || agent.identity() !== actor || !session.canPersist() || snapshot.saving || snapshot.applying || snapshot.agentExecuting ||
            !value || value.type !== component.type || value.locked) throw Error('组件或编辑权限已变化，请重新打开设置。');
        return value;
    };
    const submit = async (text: string) => {
        if (pending.current || !text.trim() || disabled) return;
        const controller = new AbortController(); pending.current = controller;
        setBusy(true); setError(''); setResponse(null); setDetail('');
        try {
            const fields = sceneAgentFields(current(), descriptors);
            if (!fields.length) throw Error('当前组件没有可由 AI 修改的 SDK 字段。');
            const result = await agent.suggest({ componentType: component.type, area: '三维组件属性', input: text.slice(0, 4000), fields: fields.map(item => item.field) }, controller.signal);
            controller.signal.throwIfAborted();
            const changes = result.changes.map(({ label, value }) => {
                const field = fields.find(item => item.field.label === label);
                if (!field) throw Error('模型建议了当前 SDK 不支持的字段。');
                const { kind } = field.field, { min, max, options } = field.descriptor;
                const valid = kind === 'number' ? typeof value === 'number' && Number.isFinite(value) && value >= (min ?? -Infinity) && value <= (max ?? Infinity)
                    : kind === 'boolean' ? typeof value === 'boolean'
                        : typeof value === 'string' && (kind !== 'color' || CSS.supports('color', value) && !/var\s*\(/i.test(value));
                const option = options?.find(item => item.label === value);
                if (!valid || kind === 'choice' && !option) throw Error('「' + label + '」的建议值不符合组件约束。');
                return { field, value: option ? option.value : value, label: view(value) };
            }).filter(change => !Object.is(change.value, change.field.stored));
            sceneAgentPatch(changes, current());
            setResponse({ result, changes, input: text });
        } catch (reason) {
            if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '生成建议失败');
        } finally {
            if (!controller.signal.aborted || pending.current === controller) {
                pending.current = null;
                if (!controller.signal.aborted || controller.signal.reason === 'stop') setBusy(false);
            }
        }
    };
    const confirm = () => {
        if (!response?.changes.length) return;
        try {
            session.execute({ type: 'update_component', id: component.id, config: sceneAgentPatch(response.changes, current()) });
            close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '修改组件失败'); }
    };
    return <DialogContent title="AI 修改三维组件" description={component.name + ' · 先检查字段差异，确认后应用到场景。'}>
        <Textarea aria-label="描述要修改的三维设置" placeholder="例如：关闭投射阴影" rows={3} maxLength={3500} value={input} onChange={event => setInput(event.target.value)} />
        <div className="w3dr-dialog-actions"><Button size="sm" loading={busy} disabled={!input.trim() || disabled} onClick={() => void submit(input.trim())}>生成修改建议</Button>{busy && <Button size="sm" onClick={() => pending.current?.abort('stop')}>停止</Button>}</div>
        {response?.result.clarification && <><p>{response.result.clarification.question}</p>
            <div className="w3dr-dialog-actions">{response.result.clarification.options.map(option => <Button key={option} size="sm" onClick={() => void submit(response.input + '\n补充要求：' + option)}>{option}</Button>)}</div>
            <Textarea aria-label={response.result.clarification.inputLabel} placeholder={response.result.clarification.inputLabel} value={detail} onChange={event => setDetail(event.target.value)} rows={2} maxLength={400} />
            <Button size="sm" disabled={!detail.trim()} onClick={() => void submit(response.input + '\n补充要求：' + detail.trim())}>提交补充</Button></>}
        {response && !response.result.clarification && (response.changes.length ? <ul aria-label="建议修改字段">{response.changes.map(change => <li key={change.field.field.label}>{change.field.field.label} · {change.field.field.current} → {change.label}</li>)}</ul>
            : <p role="status">{response.result.message || '没有需要应用的修改'}</p>)}
        {error && <p role="alert" className="w3dr-error">{error}</p>}
        <div className="w3dr-dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled || busy || !response?.changes.length} onClick={confirm}>确认修改</Button></div>
    </DialogContent>;
}

export function SceneSettingsAI({ disabled, ...props }: { component: W3DComponent; session: W3DSession; agent: SceneComponentSettingsAgent; descriptors: InspectorField[]; disabled: boolean }) {
    const [open, setOpen] = useState(false);
    return <><Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setOpen(true)}><Sparkles size={15} aria-hidden="true" />AI 修改</Button>
        <Dialog open={open} onOpenChange={setOpen}>{open && <SceneSettingsDialog {...props} disabled={disabled} close={() => setOpen(false)} />}</Dialog></>;
}
