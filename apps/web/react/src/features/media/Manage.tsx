import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Textarea } from '@w3d/ui';
import {
    deleteMedia,
    renameMedia,
    uploadMedia,
    type MediaRecord,
    type MediaTarget,
    type MediaType
} from '../../api/media';
import { useAction } from '../data/useResource';
import { mediaFileError, mediaFileTypes, quotaBytes } from './files';
import { readToken } from '../../api/client';
import { assetIdentityChanged } from '../../api/assets/owner';

export type MediaOperation =
    | { kind: 'rename'; resource: MediaRecord }
    | { kind: 'delete'; resource: MediaRecord }
    | { kind: 'upload'; target: MediaTarget; resourceType: MediaType };
export function MediaManage({
    operation,
    multiple,
    close,
    changed,
    guard: ownerGuard,
    remainingBytes
}: {
    operation: MediaOperation;
    multiple: boolean;
    close: () => void;
    changed: (resources: MediaRecord[], removed?: string) => void;
    guard?: () => void;
    remainingBytes?: number;
}) {
    const action = useAction(),
        [name, setName] = useState(
            operation.kind === 'rename' ? operation.resource.resourceName : ''
        ),
        [files, setFiles] = useState<File[]>([]),
        [tags, setTags] = useState(''),
        [description, setDescription] = useState(''),
        [uploaded, setUploaded] = useState<MediaRecord[]>([]);
    const active = useRef(false), [actor] = useState(readToken);
    const guard = () => {
        if (readToken() !== actor) throw Error(assetIdentityChanged);
        ownerGuard?.();
    };
    useEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
        };
    }, []);
    const title =
        operation.kind === 'upload'
            ? '上传' + (operation.resourceType === 'IMAGE' ? '图片' : '视频')
            : operation.kind === 'rename'
              ? '重命名资源'
              : '删除资源';
    const selectFiles = (next: File[]) => {
        setFiles(next);
        action.setError(
            next.length > (multiple ? 10 : 1)
                ? '一次最多上传 ' + (multiple ? 10 : 1) + ' 个文件'
                : ''
        );
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (operation.kind === 'rename') {
            const trimmed = name.trim();
            if (!trimmed) {
                action.setError('请输入资源名称');
                return;
            }
            void action.run(
                async () => {
                    guard();
                    const result = await renameMedia(operation.resource, trimmed);
                    guard();
                    return result;
                },
                (resource) => {
                    changed([resource]);
                    close();
                }
            );
        } else if (operation.kind === 'delete')
            void action.run(
                async () => {
                    guard();
                    await deleteMedia(operation.resource);
                    guard();
                },
                () => {
                    changed([], operation.resource.id);
                    close();
                }
            );
        else {
            if (!files.length) {
                action.setError('请选择文件');
                return;
            }
            const error = files
                .map((file) => mediaFileError(file, operation.resourceType))
                .find(Boolean);
            if (error) {
                action.setError(error);
                return;
            }
            const bytes = files.reduce((total, file) => total + file.size, 0);
            if (remainingBytes !== undefined && bytes > remainingBytes) {
                action.setError(`项目剩余 ${quotaBytes(remainingBytes)}，所选文件共 ${quotaBytes(bytes)}`);
                return;
            }
            void action.run(async () => {
                for (const file of files) {
                    guard();
                    const resource = await uploadMedia(file, {
                        ...operation.target,
                        resourceType: operation.resourceType,
                        tags,
                        description
                    });
                    if (!active.current) break;
                    setUploaded((previous) => [...previous, resource]);
                    setFiles((previous) => previous.filter((item) => item !== file));
                    guard();
                    changed([resource]);
                }
            }, close);
        }
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !action.busy) close();
            }}
        >
            <DialogContent title={title} className="screen-media-manage">
                <form onSubmit={submit}>
                    {operation.kind === 'rename' ? (
                        <FormField label="资源名称">
                            {(props) => (
                                <Input
                                    {...props}
                                    autoFocus
                                    maxLength={100}
                                    value={name}
                                    disabled={action.busy}
                                    onChange={(event) => setName(event.target.value)}
                                />
                            )}
                        </FormField>
                    ) : operation.kind === 'delete' ? (
                        <p>确定删除“{operation.resource.resourceName}”？删除后无法恢复。</p>
                    ) : (
                        <>
                            <p className="muted">
                                {mediaFileTypes[operation.resourceType].hint} ·{' '}
                                {operation.target.scope === 'public' ? '公共资源' : '当前项目资源'}
                            </p>
                            <div
                                className="media-upload-zone"
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    if (!action.busy)
                                        selectFiles(Array.from(event.dataTransfer.files));
                                }}
                            >
                                <p>点击选择文件，或拖拽文件到这里</p>
                                <FormField label="选择上传文件">
                                    {(props) => (
                                        <Input
                                            {...props}
                                            type="file"
                                            accept={mediaFileTypes[operation.resourceType].accept}
                                            multiple={multiple}
                                            disabled={action.busy}
                                            onChange={(event) =>
                                                selectFiles(Array.from(event.target.files || []))
                                            }
                                        />
                                    )}
                                </FormField>
                            </div>
                            <ul className="media-upload-list">
                                {files.map((file, index) => (
                                    <li key={index}>{file.name}</li>
                                ))}
                            </ul>
                            <FormField label="标签">
                                {(props) => (
                                    <Input
                                        {...props}
                                        placeholder="多个标签用逗号分隔"
                                        value={tags}
                                        disabled={action.busy}
                                        onChange={(event) => setTags(event.target.value)}
                                    />
                                )}
                            </FormField>
                            <FormField label="描述">
                                {(props) => (
                                    <Textarea
                                        {...props}
                                        value={description}
                                        disabled={action.busy}
                                        onChange={(event) => setDescription(event.target.value)}
                                    />
                                )}
                            </FormField>
                            {uploaded.length > 0 && (
                                <p role="status">已上传 {uploaded.length} 项</p>
                            )}
                        </>
                    )}
                    {action.error && (
                        <p role="alert" className="form-error">
                            {action.error}
                        </p>
                    )}
                    <div className="dialog-actions">
                        <Button disabled={action.busy} onClick={close}>
                            取消
                        </Button>
                        <Button
                            type="submit"
                            variant={operation.kind === 'delete' ? 'danger' : 'primary'}
                            disabled={
                                action.busy ||
                                (operation.kind === 'upload' &&
                                    (!files.length || files.length > (multiple ? 10 : 1)))
                            }
                        >
                            {action.busy
                                ? '正在处理…'
                                : operation.kind === 'delete'
                                  ? '确认删除资源'
                                  : operation.kind === 'rename'
                                    ? '确认重命名'
                                    : '开始上传'}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
