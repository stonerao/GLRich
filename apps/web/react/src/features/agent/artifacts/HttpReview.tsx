import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, FieldRow, Input, Select, Spinner } from '@w3d/ui';
import { saveAccess, type AccessDefinition } from '../../../api/data-access';
import { HttpFields } from '../../data/access/HttpFields';
import { ParametersEditor } from '../../data/access/parameters/Editor';
import { OutputFields } from '../../data/access/OutputFields';
import { useDataPermissions } from '../../data/access/permissions';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { HttpArtifact } from '@w3d/agent-react/core/types';
import '../../data/access/styles.css';

export function HttpDraftReview({ artifact, client }: { artifact: HttpArtifact; client: AgentClient }) {
    const [model, setModel] = useState<AccessDefinition>(() => { const draft = structuredClone(artifact.envelope.draft); return { accessCode: draft.accessCode, accessName: draft.accessName, httpConfig: draft.httpConfig, inputParams: draft.inputParams, outputFields: draft.outputFields, resultType: draft.resultType, sourceType: 'http', mode: 'table', sortOrder: 0, status: 1 }; }), [busy, setBusy] = useState(false), [error, setError] = useState(''), permissions = useDataPermissions();
    if (artifact.dismissed) return <p className="muted">HTTP 接入草稿已放弃。</p>;
    if (artifact.savedId) return <p role="status">HTTP 接入已保存。<Link to={'/glrich/dataaccess/edit/' + encodeURIComponent(artifact.savedId)}>打开接入</Link></p>;
    return <section className="react-agent-artifact" aria-label="HTTP接入草稿审核"><h3>HTTP 接入草稿</h3><p className="muted">确认请求、参数和输出后保存为新的数据接入。</p>
        {artifact.envelope.draft.warnings.map((warning, index) => <p className="muted" key={index}>{warning}</p>)}
        <FieldRow label="接入名称"><Input aria-label="草稿接入名称" value={model.accessName} disabled={busy} maxLength={100} onChange={event => setModel({ ...model, accessName: event.target.value })} /></FieldRow>
        <FieldRow label="接入编码"><Input aria-label="草稿接入编码" value={model.accessCode} disabled={busy} maxLength={100} onChange={event => setModel({ ...model, accessCode: event.target.value })} /></FieldRow>
        <FieldRow label="结果类型"><Select label="草稿结果类型" value={model.resultType} disabled={busy} options={[{ value: 'list', label: '列表' }, { value: 'object', label: '单个对象' }]} onValueChange={value => setModel({ ...model, resultType: value as AccessDefinition['resultType'] })} /></FieldRow>
        <details><summary>请求与认证来源</summary><HttpFields value={model.httpConfig!} disabled={busy} change={httpConfig => setModel({ ...model, httpConfig })} /></details>
        <details><summary>输入参数与输出字段</summary><ParametersEditor parameters={model.inputParams || []} change={inputParams => setModel({ ...model, inputParams })} disabled={busy} /><OutputFields fields={model.outputFields || []} change={outputFields => setModel({ ...model, outputFields })} disabled={busy} /></details>
        {error && <p role="alert" className="form-error">{error}</p>}{!permissions.canManage && <p className="muted">需要数据管理权限才能保存接入。</p>}
        <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => client.dismissArtifact()}>放弃草稿</Button><Button size="sm" variant="primary" disabled={busy || !permissions.canManage || !model.accessName.trim() || !model.accessCode.trim()} onClick={() => {
            setBusy(true); setError(''); void saveAccess({ ...model, accessName: model.accessName.trim(), accessCode: model.accessCode.trim() }).then(saved => client.consumeArtifact(saved.id!)).catch(reason => setError(reason instanceof Error ? reason.message : '保存失败')).finally(() => setBusy(false));
        }}>{busy && <Spinner />}保存为新接入</Button></div>
    </section>;
}
