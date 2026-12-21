import { useState } from 'react';
import type { ScreenComponent, ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchPublishedComponents } from '../../../features/custom-components/api';
import { useResource } from '../../../features/data/useResource';
import { ScaledPreview } from '../charts/ScaledPreview';
import { useComponentPreview } from '../data/provider';
import { CustomComponentRenderer } from './Renderer';
import { customMigrationDifferences, migrateCustomInstance, publishedReactSource, reactInstancePatch } from './migration';

function ReplacementPreview({ component }: { component: ScreenComponent }) {
    const { component: preview, available } = useComponentPreview(component);
    return <section className="custom-preview">
        <p className="muted">{available ? '当前实例数据预览' : '当前实例的数据尚未就绪，可预览组件外观。'}</p>
        <div className="custom-scaled-preview" style={{ aspectRatio: component.attr.w / component.attr.h }}>
            <ScaledPreview width={component.attr.w} height={component.attr.h} background="#101923"><CustomComponentRenderer component={preview} editing previewing /></ScaledPreview>
        </div>
    </section>;
}

export function CustomMigrationDialog({ base, session, disabled, close }: { base: ScreenComponent; session: ScreenSession; disabled?: boolean; close: () => void }) {
    const [actor] = useState(readToken), [selected, select] = useState(''), [error, setError] = useState('');
    const sameActor = actor === readToken();
    const library = useResource(actor, async signal => {
        if (actor !== readToken()) throw Error('登录身份已变化，请重新打开替换窗口');
        return fetchPublishedComponents(signal);
    }, sameActor);
    const choices = sameActor ? (library.data || []).filter(publishedReactSource) : [];
    const source = choices.find(item => item.id === selected);
    const differences = source ? customMigrationDifferences(base, source) : [];
    const preview = source ? { ...base, ...reactInstancePatch(base, source) } : undefined;
    const confirm = () => {
        if (!source || disabled) return;
        try { migrateCustomInstance(session, base, source, actor); close(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '替换失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent className="custom-migration-dialog" title="替换为 React 组件" description="替换当前实例的源码和库关联，保留实例名称、位置、数据、绑定和事件。确认后可撤销，保存页面后持久化。">
            {!sameActor ? <p className="form-error" role="alert">登录身份已变化，请重新打开替换窗口。</p>
                : library.loading ? <Spinner label="读取已发布组件" />
                : library.error ? <><p className="form-error" role="alert">{library.error}</p><Button onClick={library.reload}>重新读取组件库</Button></>
                : !choices.length ? <EmptyState title="没有已发布的 React 组件" description="发布迁移后的 React 草稿，再从这里选择要使用的版本。" />
                : <FieldRow label="已发布版本"><Select label="已发布的 React 组件" value={selected} placeholder="选择组件" disabled={disabled}
                    options={choices.map(item => ({ value: item.id, label: item.name + ' · v' + item.version }))}
                    onValueChange={value => { select(value); setError(''); }} /></FieldRow>}
            {differences.length > 0 && <div role="status" className="form-error">
                <p>此版本缺少或变更了以下能力声明。补齐后重新发布，或选择其他版本。</p>
                <ul>{differences.map(item => <li key={item}>{item}</li>)}</ul>
            </div>}
            {preview && <ReplacementPreview component={preview} />}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="custom-dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" onClick={confirm} disabled={disabled || !source || differences.length > 0}>确认替换当前实例</Button></div>
        </DialogContent>
    </Dialog>;
}
