import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FormField, Input, Select, Switch } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { assertActor } from '../../organization/authority';
import { useAction } from '../../data/useResource';
import { verifyModel } from './api';
import { blankModel, modalityOptions, modelId, protocolOptions, suggestedId, verifyTitle, type ModelConfig, type ModelProtocol, type VerifyResult } from './model';

const numericFields = [
    { key: 'contextTokens', label: '上下文 Token', min: 1000, max: 10000000 },
    { key: 'temperature', label: '温度', min: 0.01, max: 1 },
    { key: 'maxTokens', label: '最大输出 Token', min: 256, max: 200000 },
    { key: 'timeoutMs', label: '超时 ms', min: 5000, max: 300000 },
    { key: 'inputReserveTokens', label: '额外预留 Token', min: 0, max: 100000 },
    { key: 'imageTokenEstimate', label: '单图估算 Token', min: 1, max: 100000 }
] as const;

export function ModelEditor({ model, models, allowed, close, commit, onBusy }: { model: ModelConfig | null; models: ModelConfig[]; allowed: boolean; close: () => void; commit: (draft: ModelConfig, originalId: string | null) => void; onBusy: (busy: boolean) => void }) {
    const [initial] = useState(() => ({ ...blankModel(), ...model })), [draft, setDraft] = useState(initial), [actor] = useState(readToken), [discard, setDiscard] = useState(false), [showKey, setShowKey] = useState(false), [result, setResult] = useState<VerifyResult | null>(null), touched = useRef(Boolean(model)), action = useAction();
    const id = modelId(draft.id), duplicate = models.some(item => item.id === id && item.id !== model?.id), renamed = Boolean(model && id !== model.id), error = !id ? '请输入英文标识 ID' : duplicate ? '该标识已被其它模型占用' : renamed && model?.apiKeyConfigured && !draft.apiKey?.trim() ? '更换 ID 会创建新条目，请重新填写 API Key' : '', disabled = action.busy || !allowed, dirty = JSON.stringify(draft) !== JSON.stringify(initial);
    useEffect(() => { onBusy(action.busy); return () => onBusy(false); }, [action.busy, onBusy]);
    const update = <K extends keyof ModelConfig>(key: K, value: ModelConfig[K]) => { setDraft(before => ({ ...before, [key]: value })); setResult(null); };
    const requestClose = () => { if (!action.busy) { if (dirty) setDiscard(true); else close(); } };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent className="ai-model-editor" title={model ? '编辑 AI 模型' : '添加 AI 模型'} description="先更新本地列表，再保存配置。测试连接使用当前草稿，不会保存配置。"><form onSubmit={event => { event.preventDefault(); if (disabled || error) return; try { assertActor(actor, allowed); commit({ ...draft, id }, model?.id || null); } catch (reason) { action.setError(reason instanceof Error ? reason.message : '无法更新列表'); } }}><fieldset disabled={disabled}><div className="ai-model-fields">
        <FormField label="显示名称">{props => <Input {...props} value={draft.displayName} onChange={event => { const displayName = event.target.value; setDraft(before => ({ ...before, displayName, ...(!model && !touched.current ? { id: suggestedId(displayName, models) } : {}) })); }} />}</FormField>
        <FormField label="协议">{props => <Select {...props} label="模型协议" value={draft.protocol} options={protocolOptions} onValueChange={value => { setDraft(before => ({ ...before, protocol: value as ModelProtocol, baseUrl: '' })); setResult(null); }} />}</FormField>
        <FormField label="标识 ID" error={error}>{props => <Input {...props} value={draft.id} onChange={event => { touched.current = true; update('id', modelId(event.target.value)); }} />}</FormField>
        <FormField label="Base URL">{props => <Input {...props} value={draft.baseUrl} placeholder={draft.protocol === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.deepseek.com'} onChange={event => update('baseUrl', event.target.value)} />}</FormField>
        <FormField label="API Key">{props => <div className="ai-model-key-field"><Input {...props} type={showKey ? 'text' : 'password'} autoComplete="new-password" value={draft.apiKey || ''} placeholder={model?.apiKeyConfigured ? '留空保留已有 Key' : '填写 Key，或使用服务端协议环境变量'} onChange={event => update('apiKey', event.target.value)} /><Button size="sm" aria-label={showKey ? '隐藏新 Key' : '显示新 Key'} aria-pressed={showKey} disabled={disabled} onClick={() => setShowKey(before => !before)}>{showKey ? '隐藏' : '显示'}</Button></div>}</FormField>
        {(['defaultModel', 'advancedModel', 'fastModel'] as const).map((key, i) => <FormField key={key} label={['默认模型', '高级模型', '快速模型'][i]}>{props => <Input {...props} value={draft[key]} placeholder={i ? '留空则使用默认模型' : '模型名称'} onChange={event => update(key, event.target.value)} />}</FormField>)}
        {numericFields.map(field => <FormField key={field.key} label={field.label}>{props => <Input {...props} type="number" required min={field.min} max={field.max} step={field.key === 'temperature' ? 'any' : 1} value={draft[field.key] ?? ''} onChange={event => update(field.key, event.target.value === '' ? undefined : Number(event.target.value))} />}</FormField>)}
        <FormField label="输入估算方式">{props => <Select {...props} label="输入估算方式" value={draft.inputTokenEstimator || 'utf8-bytes'} options={[{ value: 'utf8-bytes', label: '保守估算（默认）' }, { value: 'utf8-half-bytes', label: '宽松估算（需校准）' }]} onValueChange={value => update('inputTokenEstimator', value as ModelConfig['inputTokenEstimator'])} />}</FormField>
        <FormField label="启用模型">{props => <Switch {...props} checked={draft.enabled} onCheckedChange={value => update('enabled', value)} />}</FormField>
    </div><section className="ai-model-modalities"><h3>支持的内容类型</h3>{modalityOptions.map(option => <label key={option.value}><Checkbox checked={draft.modalities?.includes(option.value)} onCheckedChange={checked => { const next = checked ? [...(draft.modalities || []), option.value] : draft.modalities?.filter(value => value !== option.value) || []; update('modalities', next.length ? next : ['text']); }} /><span>{option.label}</span></label>)}<p className="muted">仅勾选模型实际支持的类型，未勾选任何类型时按文本处理。输入、图片和预留 Token 均为估算，请按模型校准。</p></section>
    <p className="muted">Key 留空保留同 ID 已保存的 Key 和环境变量声明；遮罩不会回写。更换 ID 相当于替换条目，旧 Key 不会自动迁移。</p>
    {result && <div className={result.ok ? 'ai-model-result' : 'form-error'} role="status"><strong>{verifyTitle(result)}</strong><p>{result.message}</p>{result.ok && <small>{result.latencyMs}ms · {result.protocol} · {result.model}</small>}{!result.usedDraftApiKey && <p>本次沿用服务端已保存或环境变量中的 Key。</p>}</div>}
    {action.error && <p className="form-error" role="alert">{action.error}</p>}</fieldset><footer className="dialog-actions"><Button disabled={action.busy} onClick={requestClose}>取消</Button><Button disabled={disabled || Boolean(error)} onClick={() => { void action.run(async () => { assertActor(actor, allowed); return verifyModel({ ...draft, id }, model?.id || null); }, setResult); }}>测试连接</Button><Button type="submit" variant="primary" disabled={disabled || Boolean(error)}>{model ? '更新到列表' : '添加到列表'}</Button></footer></form></DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃模型草稿？" description="尚未更新到列表的输入将被丢弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃草稿</Button></div></DialogContent></Dialog>}</>;
}
