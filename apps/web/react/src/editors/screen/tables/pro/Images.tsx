import { useState } from 'react';
import { Button, FieldRow, Input } from '@w3d/ui';
import { findComponentById, readPath, writePath } from '@w3d/screen-core';
import { useAssetUrl } from '../../../../api/assets/provider';
import { MediaPicker } from '../../../../features/media/Picker';
import type { ScreenInspectorProps } from '../../types';
import { CommitInput } from '../../charts/Fields';

export function setProPickerValue(input: ScreenInspectorProps, path: (string | number)[], value: string, label: string) {
    if (findComponentById(input.session.getSnapshot().document, input.component.id)?.option !== input.component.option) throw Error('组件配置已变化，请重新打开选择器');
    input.session.updateComponent(input.component.id, draft => writePath(draft.option, path, value), { label });
}

export function ProImageField({ input, path, label, editable = false }: { input: ScreenInspectorProps; path: (string | number)[]; label: string; editable?: boolean }) {
    const [error, setError] = useState(''), value = String(readPath(input.component.option, path) ?? '');
    const preview = useAssetUrl(value);
    const choose = (url: string) => {
        try { setProPickerValue(input, path, url, '选择' + label); setError(''); return true; }
        catch (reason) { setError(reason instanceof Error ? reason.message : '资源选择失败'); return false; }
    };
    const projectId = String(input.session.getSnapshot().document.editCanvasConfig.projectId || '');
    return <div><FieldRow label={label}>{editable ? <CommitInput label={label} value={value} onCommit={choose} disabled={input.disabled} /> : <Input aria-label={label} value={value} readOnly />}</FieldRow>
        <div className="dialog-actions"><MediaPicker projectId={projectId} types={['IMAGE']} resourceType="IMAGE" label={'选择' + label} disabled={input.disabled} choose={resource => choose(resource.url)} />
            <Button size="sm" disabled={input.disabled || !value} onClick={() => choose('')}>清除{label}</Button></div>
        {preview.url && <img src={preview.url} alt={label} style={{ maxWidth: 60, maxHeight: 30 }} />}
        {preview.error && <p role="status">图片加载失败 · {preview.error}</p>}
        {error && <p role="alert">{error}</p>}
    </div>;
}
