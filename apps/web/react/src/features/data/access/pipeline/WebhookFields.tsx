import { useState } from 'react';
import { Button, CommitTextField, FieldRow, Input } from '@w3d/ui';
import { readWebhookStatus, rotateWebhookToken, webhookEventUrl } from '../../../../api/access-dataset';
import { ApiError } from '../../../../api/client';
import { useAction, useResource } from '../../useResource';
import { SourceSamplePicker, sampledFields } from './NodePreview';
import type { PipelineNode } from './types';

export function WebhookFields({ accessId, node, disabled, change }: {
    accessId?: string; node: PipelineNode; disabled?: boolean;
    change: (patch: Partial<PipelineNode>) => void;
}) {
    const config = node.webhookConfig || {};
    const [token, setToken] = useState('');
    const action = useAction();
    const resource = useResource((accessId || '') + ':' + node.id, async signal => {
        try { return await readWebhookStatus(accessId!, node.id, signal); }
        catch (error) {
            if (error instanceof ApiError && error.status === 404) return null;
            throw error;
        }
    }, Boolean(accessId) && !disabled);
    const status = resource.data;
    return <>
        <FieldRow label="接收数据路径" hint="留空使用完整 JSON，支持对象或对象数组。">
            <CommitTextField label="接收数据路径" value={config.responsePath} disabled={disabled}
                onValueCommit={responsePath => change({ webhookConfig: { ...config, responsePath } })} />
        </FieldRow>
        <FieldRow label="更新主键" hint="留空使用最近一次推送。设置字段后，按该字段新增或更新记录。">
            <CommitTextField label="Webhook 更新主键" value={config.primaryKey} disabled={disabled}
                onValueCommit={primaryKey => change({ webhookConfig: { ...config, primaryKey: primaryKey.trim() } })} />
        </FieldRow>
        <SourceSamplePicker sample={status?.sample} disabled={disabled} apply={candidate => change({
            webhookConfig: { ...config, responsePath: candidate.path },
            outputFields: sampledFields(node, candidate)
        })} />
        {!disabled && <section className="access-section">
            <div className="section-heading"><h3>推送地址与凭证</h3>
                {accessId && <Button size="sm" disabled={resource.loading} onClick={resource.reload}>检查接收状态</Button>}
            </div>
            {resource.loading && <p role="status" className="muted">读取接收状态…</p>}
            {resource.error && <p role="alert" className="form-error">{resource.error}</p>}
            {!status && !resource.loading && !resource.error && <p className="muted">保存接入后可以生成推送凭证。</p>}
            {accessId && status && <>
                <Input readOnly aria-label="Webhook 推送地址" value={webhookEventUrl(accessId, node.id)} />
                <p className="muted">使用 POST 提交 JSON，认证请求头为 Authorization: Bearer &lt;令牌&gt;。重试可带相同的 Idempotency-Key。</p>
                <div className="access-actions">
                    <Button size="sm" disabled={action.busy}
                        onClick={() => void action.run(() => rotateWebhookToken(accessId, node.id), value => { setToken(value.token); resource.reload(); })}>
                        {status.enabled ? '重新生成令牌' : '生成令牌'}
                    </Button>
                    <span className="muted">{status.receivedAt ? '最近接收 ' + new Date(status.receivedAt).toLocaleString('zh-CN') : '等待首次推送'}</span>
                </div>
                {status.enabled && <p className="muted">重新生成会使上一枚令牌失效。</p>}
                {token && <FieldRow label="推送令牌" hint="请保存令牌，关闭后需要重新生成。">
                    <Input readOnly aria-label="Webhook 推送令牌" value={token} />
                </FieldRow>}
            </>}
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
        </section>}
    </>;
}
