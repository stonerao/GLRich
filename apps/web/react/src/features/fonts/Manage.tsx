import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input } from '@w3d/ui';
import { deleteFont, uploadFont, type FontResource } from '../../api/fonts';
import { useAction } from '../data/useResource';
import { fontAccept, fontFileError } from './files';

export function FontManage({
    target,
    changed,
    close,
    guard
}: {
    target: FontResource | 'upload';
    changed: (removed?: string) => void;
    close: () => void;
    guard?: () => void;
}) {
    const action = useAction(),
        [file, setFile] = useState<File | null>(null),
        uploading = target === 'upload';
    const select = (files: File[]) => {
        setFile(files.length === 1 ? files[0] : null);
        action.setError(
            files.length > 1 ? '一次只能上传一个字体文件' : files[0] ? fontFileError(files[0]) : ''
        );
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (target === 'upload') {
            if (!file) {
                action.setError('请选择字体文件');
                return;
            }
            const error = fontFileError(file);
            if (error) {
                action.setError(error);
                return;
            }
            void action.run(
                async () => {
                    guard?.();
                    const value = await uploadFont(file);
                    guard?.();
                    return value;
                },
                () => {
                    changed();
                    close();
                }
            );
        } else
            void action.run(
                async () => {
                    guard?.();
                    await deleteFont(target.id);
                    guard?.();
                },
                () => {
                    changed(target.id);
                    close();
                }
            );
    };
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !action.busy) close();
            }}
        >
            <DialogContent
                title={uploading ? '上传字体' : '删除字体'}
                className="font-manage-dialog"
            >
                <form onSubmit={submit}>
                    {uploading ? (
                        <div
                            className="font-upload-zone"
                            onDragOver={(event) => event.preventDefault()}
                            onDrop={(event) => {
                                event.preventDefault();
                                if (!action.busy) select(Array.from(event.dataTransfer.files));
                            }}
                        >
                            <p>选择字体，或拖拽文件到这里</p>
                            <p className="muted">TTF、OTF、WOFF、WOFF2，最大 5 MB</p>
                            <FormField label="字体文件">
                                {(props) => (
                                    <Input
                                        {...props}
                                        type="file"
                                        accept={fontAccept}
                                        disabled={action.busy}
                                        onChange={(event) =>
                                            select(Array.from(event.target.files || []))
                                        }
                                    />
                                )}
                            </FormField>
                            {file && <p>{file.name}</p>}
                        </div>
                    ) : (
                        <p>确定删除字体“{target.fontName}”？删除后无法恢复。</p>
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
                            variant={uploading ? 'primary' : 'danger'}
                            disabled={action.busy || (uploading && !file)}
                        >
                            {action.busy
                                ? '正在处理…'
                                : uploading
                                  ? '开始上传字体'
                                  : '确认删除字体'}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
