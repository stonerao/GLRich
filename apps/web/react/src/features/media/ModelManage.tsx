import { useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input } from '@w3d/ui';
import { deleteModelResource, renameModelResource, uploadModelResource, type ModelResource } from '../../api/model-resources';
import type { MediaTarget } from '../../api/media';
import { useAction } from '../data/useResource';
import { mediaFileSize } from './files';

export type ModelOperation =
    | { kind: 'upload'; target: MediaTarget; maxFileSize: number }
    | { kind: 'rename' | 'delete'; target: MediaTarget; resource: ModelResource };

export function ModelManage({ operation, close, changed, guard }: {
    operation: ModelOperation; close(): void; changed(removed?: string): void; guard(): void;
}) {
    const action = useAction(), [file, setFile] = useState<File | null>(null);
    const [name, setName] = useState(operation.kind === 'rename' ? operation.resource.name : '');
    const uploadId = useRef('');
    const title = operation.kind === 'upload' ? '上传模型' : operation.kind === 'rename' ? '重命名模型' : '删除模型';
    const submit = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = name.trim();
        if (operation.kind !== 'delete' && !trimmed) { action.setError('请输入模型名称'); return; }
        if (operation.kind === 'upload') {
            if (!file) { action.setError('请选择模型文件'); return; }
            if (!/\.(?:glb|gltf|fbx)$/i.test(file.name)) { action.setError('只支持 GLB、GLTF 和 FBX 文件'); return; }
            if (file.size > operation.maxFileSize) { action.setError('模型文件不能超过 ' + mediaFileSize(operation.maxFileSize)); return; }
            if (/\.glb$/i.test(file.name) && !uploadId.current) uploadId.current = crypto.randomUUID();
            void action.run(async () => { guard(); await uploadModelResource(operation.target, file, trimmed, uploadId.current || undefined); guard(); }, () => { changed(); close(); });
        } else if (operation.kind === 'rename') {
            void action.run(async () => { guard(); await renameModelResource(operation.target, operation.resource.id, trimmed); guard(); }, () => { changed(); close(); });
        } else {
            void action.run(async () => { guard(); await deleteModelResource(operation.target, operation.resource.id); guard(); }, () => { changed(operation.resource.id); close(); });
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={title} className="screen-media-manage">
        <form onSubmit={submit}>
            {operation.kind === 'delete' ? <p>确定删除“{operation.resource.name}”？删除后无法恢复。</p> : <>
                <FormField label="模型名称">{props => <Input {...props} autoFocus maxLength={100} value={name} disabled={action.busy} onChange={event => { setName(event.target.value); uploadId.current = ''; }} />}</FormField>
                {operation.kind === 'upload' && <><p className="muted">支持 GLB、GLTF、FBX；单个文件不超过 {mediaFileSize(operation.maxFileSize)}。</p>
                    <FormField label="选择模型文件">{props => <Input {...props} type="file" accept=".glb,.gltf,.fbx" disabled={action.busy} onChange={event => {
                        const selected = event.target.files?.[0] || null; setFile(selected); uploadId.current = '';
                        if (selected) setName(selected.name.replace(/\.[^/.]+$/, ''));
                    }} />}</FormField></>}
            </>}
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button type="submit" variant={operation.kind === 'delete' ? 'danger' : 'primary'} disabled={action.busy || operation.kind === 'upload' && !file}>{action.busy ? '正在处理…' : operation.kind === 'delete' ? '确认删除' : operation.kind === 'upload' ? '开始上传' : '保存名称'}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
