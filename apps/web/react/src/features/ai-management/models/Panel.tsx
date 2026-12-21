import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { DraftGuard } from '../../data/access/DraftGuard';
import { useAction, useResource } from '../../data/useResource';
import { assertActor } from '../../organization/authority';
import { fetchModelConfig, saveModelConfig } from './api';
import { ModelEditor } from './Editor';
import { commitModel, editableList, modalityOptions, modelPayload, protocolOptions, removeModel, type ModelConfig, type ModelList } from './model';
import './style.css';
import type { PendingState } from '../state';

interface PanelOptions { guard?: boolean; onPendingChange?: (state: PendingState) => void; onSaved?: (remote: ModelList) => void }

function ModelManager({ initial, allowed, guard = true, onPendingChange, onSaved }: { initial: ModelList; allowed: boolean } & PanelOptions) {
    const [base, setBase] = useState(() => editableList(initial)), [config, setConfig] = useState(base), [actor] = useState(readToken), [editing, setEditing] = useState<{ model: ModelConfig | null } | null>(null), [editorBusy, setEditorBusy] = useState(false), [confirm, setConfirm] = useState<{ kind: 'delete'; id: string } | { kind: 'refresh' } | null>(null), [notice, setNotice] = useState(''), action = useAction();
    const dirty = JSON.stringify(config) !== JSON.stringify(base), disabled = !allowed || action.busy || Boolean(editing), pendingDraft = dirty || Boolean(editing), pendingAction = action.busy || editorBusy, adopt = (remote: ModelList) => { const value = editableList(remote); setBase(value); setConfig(value); onSaved?.(remote); };
    useEffect(() => { onPendingChange?.({ dirty: pendingDraft, busy: pendingAction }); }, [pendingDraft, pendingAction, onPendingChange]);
    useEffect(() => () => onPendingChange?.({ dirty: false, busy: false }), [onPendingChange]);
    const refresh = () => { void action.run(async () => { assertActor(actor, allowed); return fetchModelConfig(); }, remote => { adopt(remote); setConfirm(null); setNotice('已重新读取配置。'); }); };
    return <section className="ai-model-panel">{guard && <DraftGuard dirty={pendingDraft} busy={pendingAction} />}<div className="workspace-list-toolbar"><span className="ai-model-count">已添加 {config.models.length} 个模型</span>
        <div className="workspace-list-actions"><Button disabled={disabled} onClick={() => setEditing({ model: null })}>添加模型</Button><Button variant="primary" disabled={disabled || !dirty} onClick={() => { void action.run(async () => { assertActor(actor, allowed); return saveModelConfig(modelPayload(config)); }, remote => { adopt(remote); setNotice('AI 模型配置已保存。'); }); }}>保存配置</Button><Button disabled={disabled} onClick={() => { if (dirty) setConfirm({ kind: 'refresh' }); else refresh(); }}>放弃改动并刷新</Button>{dirty && <span role="status">有未保存的改动</span>}</div></div>
        <div className="ai-model-list">{config.models.length === 0 ? <EmptyState title="尚未添加模型" description="添加 OpenAI 兼容或 Anthropic 协议模型，配置后供 Agent 使用。" /> : config.models.map(item => <article key={item.id} className="ai-model-row" data-active={config.activeModelId === item.id}><div className="ai-model-main"><div className="ai-model-title"><h3>{item.displayName || item.id}</h3><span>{protocolOptions.find(option => option.value === item.protocol)?.label}</span><span>{config.activeModelId === item.id ? '当前使用' : item.enabled ? '已启用' : '未启用'}</span><span>{item.apiKey ? '新 Key 待保存' : item.apiKeyMask ? 'Key ' + item.apiKeyMask : item.apiKeyConfigured ? 'Key 已配置' : '缺少 API Key'}</span></div><p>{item.baseUrl || '未填写 Base URL'} · {item.defaultModel || '未填写模型名称'}</p><small>ID {item.id} · 上下文 {item.contextTokens ?? 32768} Token · {(item.modalities?.length ? item.modalities : ['text']).map(value => modalityOptions.find(option => option.value === value)?.label).join(' / ')}</small></div><div className="ai-model-row-actions"><Button size="sm" disabled={disabled || config.activeModelId === item.id} onClick={() => { setConfig(before => ({ ...before, activeModelId: item.id })); setNotice(''); }}>设为当前使用</Button><Button size="sm" disabled={disabled} aria-label={'编辑模型 ' + item.displayName} onClick={() => setEditing({ model: item })}>编辑</Button><Button size="sm" variant="danger" disabled={disabled} aria-label={'删除模型 ' + item.displayName} onClick={() => setConfirm({ kind: 'delete', id: item.id })}>删除</Button></div></article>)}</div>
        {notice && <p role="status">{notice}</p>}{action.error && <p className="form-error" role="alert">{action.error}</p>}
        {editing && <ModelEditor model={editing.model} models={config.models} allowed={allowed} onBusy={setEditorBusy} close={() => setEditing(null)} commit={(draft, originalId) => { setConfig(before => commitModel(before, draft, originalId)); setEditing(null); setNotice('已更新本地列表，保存配置后生效。'); }} />}
        {confirm && <Dialog open onOpenChange={open => { if (!open && !action.busy) setConfirm(null); }}><DialogContent title={confirm.kind === 'delete' ? '从模型列表删除？' : '放弃未保存的模型配置？'} description={confirm.kind === 'delete' ? (confirm.id === config.activeModelId ? '该模型正在使用。删除后将选择剩余模型，保存后生效；列表为空时 Agent 将无法调用。' : '删除只改变本地列表，保存配置后才生效。') : '将重新读取服务端配置，丢弃本地列表、当前模型和待保存 Key 的修改。'}><div className="dialog-actions"><Button disabled={action.busy} onClick={() => setConfirm(null)}>继续编辑</Button><Button variant="danger" disabled={!allowed || action.busy} onClick={() => { if (confirm.kind === 'refresh') refresh(); else { setConfig(before => removeModel(before, confirm.id)); setConfirm(null); setNotice('删除已加入本地改动，保存配置后生效。'); } }}>{confirm.kind === 'delete' ? '删除模型' : '放弃并刷新'}</Button></div>{action.error && <p className="form-error" role="alert">{action.error}</p>}</DialogContent></Dialog>}
    </section>;
}

export function AIModelPanel({ userId, allowed, ...options }: { userId: string; allowed: boolean } & PanelOptions) {
    const resource = useResource(userId, signal => fetchModelConfig(signal), allowed);
    if (!allowed) return <EmptyState title="无权管理 AI 模型" description="需要平台管理权限。" />;
    if (resource.loading) return <Spinner label="读取 AI 模型配置" />;
    if (resource.error || !resource.data) return <EmptyState title="模型配置读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} />;
    return <ModelManager key={userId} initial={resource.data} allowed={allowed} {...options} />;
}
