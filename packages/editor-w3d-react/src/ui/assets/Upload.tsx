import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, Input, Spinner } from '@w3d/ui';
import type { AssetHost, AssetScope } from '@w3d/contracts';
import type { W3DRuntimeOptions } from '../../runtime/scene.js';
import { ModelPreview, type ModelInfo, type ModelPreviewHandle } from './ModelPreview.js';
import { HdrPreview } from './HdrPreview.js';
import { assetSize } from './picker.js';

const formats: Record<string, string[]> = { model: ['glb', 'gltf', 'fbx'], splat: ['ply', 'splat', 'ksplat', 'spz'], texture: ['jpg', 'jpeg', 'png', 'webp'], image: ['jpg', 'jpeg', 'png', 'webp'], hdr: ['hdr', 'exr'], geojson: ['geojson', 'json'] };
const accepts = Object.fromEntries(Object.entries(formats).map(([category, extensions]) => [category, extensions.map(extension => '.' + extension).join(',')]));
export interface AssetUploadProps { category: string; projectId: string; scope: AssetScope; maxFileSize?: number; path?: string; host: AssetHost; runtimeOptions?: W3DRuntimeOptions; isCurrent(): boolean; onClose(): void; onUploaded(): void }
export function AssetUpload({ category, projectId, scope, maxFileSize, path, host, runtimeOptions, isCurrent: ownsContext, onClose, onUploaded }: AssetUploadProps) {
    const [files, setFiles] = useState<File[]>([]), [name, setName] = useState(''), [thumbnail, setThumbnail] = useState<Blob | null>(null), [info, setInfo] = useState<ModelInfo | null>(null);
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), [completed, setCompleted] = useState<string[]>([]);
    const input = useRef<HTMLInputElement>(null), model = useRef<ModelPreviewHandle>(null), mounted = useRef(false), pending = useRef(false), fileOwner = useRef(files);
    fileOwner.current = files;
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const preview = category === 'model' || category === 'hdr', title = ({ model: '模型', splat: '高斯泼溅', hdr: 'HDR / EXR', texture: '纹理', image: '图片', geojson: 'GeoJSON' } as Record<string, string>)[category];
    const upload = async () => {
        if (!files.length || pending.current || !host.upload || (preview && (!name.trim() || !thumbnail))) return;
        pending.current = true; setBusy(true); setError(''); const original = files, succeeded: string[] = [], failed: File[] = [], failures: string[] = [];
        const isCurrent = () => mounted.current && fileOwner.current === original && ownsContext();
        try {
            let image = thumbnail;
            if (category === 'model') {
                image = await model.current?.capture() || null;
                if (!isCurrent()) return;
                if (!image) throw new Error('当前预览截图生成失败，请重试');
            }
            for (const file of original) {
                if (!isCurrent()) return;
                try {
                    await host.upload({ file, category, projectId, scope, path, name: preview ? name.trim() : file.name.replace(/\.[^/.]+$/, ''),
                        thumbnail: image, modelInfo: category === 'model' ? info : undefined });
                    succeeded.push(file.name);
                } catch (reason) { failed.push(file); failures.push(file.name + '：' + (reason instanceof Error ? reason.message : '上传失败')); }
            }
            if (!isCurrent()) return;
            setCompleted(previous => [...previous, ...succeeded]);
            if (succeeded.length) onUploaded();
            if (!failed.length) onClose();
            else { if (!preview) setFiles(failed); setError(failures.join('\n')); }
        } catch (reason) { if (isCurrent()) setError(reason instanceof Error ? reason.message : '上传失败'); }
        finally { pending.current = false; if (mounted.current) setBusy(false); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title={'上传' + title} description={'保存到' + (scope === 'public' ? '公共资源' : '当前项目') + '。文件上传成功后会出现在资源库中。'} className="w3dr-upload-dialog">
        <div className="w3dr-upload-form"><label>资源文件<input ref={input} aria-label="资源上传文件" type="file" accept={accepts[category]} multiple={!preview} disabled={busy} onChange={event => {
            const chosen = Array.from(event.target.files || []); event.target.value = '';
            if (!chosen.length) return;
            const invalid = chosen.filter(file => !formats[category]?.includes((file.name.split('.').pop() || '').toLowerCase()));
            if (invalid.length) { setFiles([]); setName(''); setThumbnail(null); setInfo(null); setCompleted([]); setError('不支持的文件格式：' + invalid.map(file => file.name).join('、')); return; }
            const oversized = maxFileSize ? chosen.filter(file => file.size > maxFileSize) : [];
            if (oversized.length) { setFiles([]); setName(''); setThumbnail(null); setInfo(null); setCompleted([]); setError('文件超过 ' + assetSize(maxFileSize!) + ' 的上传限制：' + oversized.map(file => file.name).join('、')); return; }
            setFiles(chosen); setName(chosen[0].name.replace(/\.[^/.]+$/, '')); setThumbnail(null); setInfo(null); setError(''); setCompleted([]);
        }} /></label>
            {maxFileSize && <p className="w3dr-property-message">单个文件上限：{assetSize(maxFileSize)}</p>}
            {files.length > 0 && <div className="w3dr-upload-files">{files.map(file => <span key={file.name}>{file.name} · {assetSize(file.size)}</span>)}</div>}
            {preview && <label>资源名称<Input aria-label="上传资源名称" maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>}
            {files[0] && category === 'model' && <ModelPreview key={files[0].name + files[0].lastModified + files[0].size} ref={model} file={files[0]} runtimeOptions={runtimeOptions} onLoaded={value => { if (fileOwner.current === files) setInfo(value); }} onThumbnail={value => { if (fileOwner.current === files) setThumbnail(value); }} onError={message => { if (fileOwner.current === files) { setThumbnail(null); setError(message); } }} />}
            {files[0] && category === 'hdr' && <HdrPreview file={files[0]} onThumbnail={value => { if (fileOwner.current === files) setThumbnail(value); }} onError={message => { if (fileOwner.current === files) { setThumbnail(null); setError(message); } }} />}
            {completed.length > 0 && <p role="status">已上传：{completed.join('、')}</p>}{error && <p role="alert" className="w3dr-error">{error}</p>}
        </div><div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭</Button><Button variant="primary" disabled={busy || !files.length || !host.upload || (preview && (!name.trim() || !thumbnail))} onClick={() => { void upload(); }}>{busy && <Spinner label="正在上传" />}{busy ? '正在上传…' : '确认上传'}</Button></div>
    </DialogContent></Dialog>;
}
