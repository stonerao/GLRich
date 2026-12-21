import { useEffect, useRef, useState } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { Button, ColorField, FieldRow, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { useAssetUrl } from '../../../api/assets/provider';
import { uploadMedia } from '../../../api/media';
import { MediaPickerDialog } from '../../../features/media/Picker';

const accept = 'image/png,image/jpeg,image/gif', limit = 5 * 1024 * 1024;
export function backgroundFileError(file: File) {
    if (file.size > limit) return '背景图片不能超过 5 MB';
    return accept.split(',').includes(file.type) ? '' : '请选择 PNG、JPG 或 GIF 图片';
}
export function CanvasBackground({ session, disabled, run }: { session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const canvas = session.getSnapshot().document.editCanvasConfig, projectId = String(canvas.projectId || '');
    const image = useAssetUrl(String(canvas.backgroundImage || ''));
    const [uploading, setUploading] = useState(false), [picker, setPicker] = useState<{ owner: ScreenSession; identity: string } | null>(null), [error, setError] = useState('');
    const epoch = useRef(0), active = useRef(false), input = useRef<HTMLInputElement>(null);
    const invalidate = () => { epoch.current++; setUploading(false); };
    useEffect(() => {
        active.current = true;
        const signature = () => { const canvas = session.getSnapshot().document.editCanvasConfig; return JSON.stringify([canvas.projectId, canvas.pageUid, canvas.backgroundImage, canvas.selectColor]); };
        let previous = signature();
        const unsubscribe = session.subscribe(() => { const next = signature(); if (previous !== next) { previous = next; epoch.current++; setUploading(false); } });
        return () => { active.current = false; epoch.current++; unsubscribe(); };
    }, [session]);
    const change = (label: string, update: (config: typeof canvas) => void) => { invalidate(); setError(''); run(() => session.execute({ label }, document => update(document.editCanvasConfig))); };
    const upload = async (file: File) => {
        if (disabled) return;
        invalidate(); setError('');
        const invalid = backgroundFileError(file); if (invalid) { setError(invalid); return; }
        if (!projectId) { setError('请先打开工程'); return; }
        const token = { epoch: epoch.current, identity: readToken() };
        const current = () => active.current && token.epoch === epoch.current && token.identity === readToken();
        setUploading(true);
        try {
            const resource = await uploadMedia(file, { scope: 'project', projectId, resourceType: 'IMAGE', tags: '', description: 'Canvas background image' });
            if (!current()) return;
            if (!resource.url) throw new Error('上传结果缺少资源地址');
            session.execute({ label: '上传画布背景' }, document => { document.editCanvasConfig.backgroundImage = resource.url; document.editCanvasConfig.selectColor = false; });
        } catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : '背景上传失败'); }
        finally { if (current()) setUploading(false); }
    };
    return <section className="screen-canvas-background" aria-label="画布背景设置">
        <FieldRow label="背景颜色"><ColorField label="画布背景颜色" value={typeof canvas.background === 'string' ? canvas.background : 'transparent'} disabled={disabled}
            onValueChange={background => change('修改画布背景', canvas => { canvas.background = background; })} /></FieldRow>
        <FieldRow label="背景模式"><Select label="画布背景模式" value={canvas.selectColor ? 'color' : 'image'} disabled={disabled} options={[{ value: 'color', label: '颜色背景' }, { value: 'image', label: '图片背景' }]}
            onValueChange={mode => change('修改画布背景模式', canvas => { canvas.selectColor = mode === 'color'; })} /></FieldRow>
        <FieldRow label="背景图片"><Input aria-label="画布背景图片" key={String(canvas.backgroundImage || '')} defaultValue={String(canvas.backgroundImage || '')} disabled={disabled} placeholder="资源地址"
            onBlur={event => { const value = event.target.value; if (value !== String(canvas.backgroundImage || '')) change('修改画布背景图片', canvas => { canvas.backgroundImage = value; if (value) canvas.selectColor = false; }); }} /></FieldRow>
        <div className="screen-canvas-background-upload" aria-busy={uploading} onDragOver={event => { if (!disabled && event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDrop={event => { if (!disabled && event.dataTransfer.files.length) { event.preventDefault(); const file = event.dataTransfer.files[0]; void upload(file); } }}>
            {image.url && <img src={image.url} alt="画布背景预览" />}
            <input ref={input} className="mogl-visually-hidden" aria-label="上传画布背景图片" type="file" accept={accept} disabled={disabled || uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
            <Button size="sm" disabled={disabled || uploading} onClick={() => input.current?.click()}>{uploading ? <><Spinner />上传中…</> : '上传背景图片'}</Button><small className="muted">可拖入 PNG、JPG、GIF，最大 5 MB</small>
        </div>
        <div className="screen-canvas-actions"><Button size="sm" disabled={disabled} onClick={() => { invalidate(); setPicker({ owner: session, identity: readToken() }); }}>从资源库选择</Button>
            <Button size="sm" disabled={disabled || !canvas.backgroundImage} onClick={() => change('清除画布背景图片', canvas => { delete canvas.backgroundImage; canvas.selectColor = true; })}>清除背景</Button>
            <Button size="sm" disabled={disabled || !canvas.background} onClick={() => change('清除画布背景颜色', canvas => { delete canvas.background; if (canvas.backgroundImage) canvas.selectColor = false; })}>清除颜色</Button>
        </div>
        {(error || image.error) && <p role="alert" className="form-error">{error || image.error}</p>}
        {picker?.owner === session && <MediaPickerDialog projectId={projectId} resourceType="IMAGE" types={['IMAGE']} preferredScope="public" close={() => setPicker(null)} choose={resource => {
            if (!active.current || disabled || picker.identity !== readToken()) return false;
            change('选择画布背景资源', canvas => { canvas.backgroundImage = resource.url; canvas.selectColor = false; }); setPicker(null);
        }} />}
    </section>;
}
