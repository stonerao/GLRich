import { useRef, useState } from 'react';
import { Boxes } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, FormField, Input } from '@w3d/ui';
import { readToken } from '../../api/client';
import { DraftGuard } from '../data/access/DraftGuard';
import { useAction } from '../data/useResource';
import { createCustomComponent, customAccountRequest } from './api';
import { GenerationPanel, useComponentGeneration } from './Generation';
import { CustomPreview, type CustomPreviewHandle } from './Preview';
import { PropertyDefaults } from './PropertyDefaults';
import { defaultReactSource, type CustomComponent, type CustomSource } from './source';
import { useLibraryPending } from './pending';

export function CreateDialog({ close, created }: { close: () => void; created: (component: CustomComponent) => void }) {
    const [name, setName] = useState(''), [description, setDescription] = useState(''), [actor] = useState(readToken);
    const [source, setSource] = useState<CustomSource | null>(null), [previewError, setPreviewError] = useState(''), [discard, setDiscard] = useState(false);
    const previewRef = useRef<CustomPreviewHandle>(null), action = useAction(), generation = useComponentGeneration(actor);
    const dirty = Boolean(name || description || generation.prompt || source), busy = action.busy || generation.busy;
    useLibraryPending(dirty, busy);
    const requestClose = () => {
        if (busy) return;
        if (dirty) setDiscard(true);
        else close();
    };
    const save = () => {
        if (!name.trim() || busy) return;
        void action.run(async () => {
            const previewImage = source ? await previewRef.current?.capture().catch(() => undefined) : undefined;
            return customAccountRequest(actor, () => createCustomComponent({
                ...(source ?? defaultReactSource), name: name.trim(), description, previewImage, agentGenerated: Boolean(source),
            }));
        }, created);
    };
    return <>
        <DraftGuard dirty={dirty} busy={busy} discard={close} />
        <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
            <DialogContent className="custom-library-editor-dialog custom-create-dialog" title="新建自定义组件" description="用提示词生成 React 组件，预览并调整属性后保存草稿。">
                <div className="custom-library-editor-columns custom-create-columns">
                    <div className="custom-create-form">
                        <FormField label="组件名称">{props => <Input {...props} aria-label="新组件名称" autoFocus required maxLength={120} value={name} disabled={busy} onChange={event => setName(event.target.value)} />}</FormField>
                        <FormField label="描述">{props => <Input {...props} value={description} disabled={busy} onChange={event => setDescription(event.target.value)} />}</FormField>
                        <GenerationPanel generation={generation} disabled={action.busy} hasSource={Boolean(source)} submit={() => {
                            if (!action.busy) generation.generate(setSource, source ?? undefined, previewError);
                        }} />
                    </div>
                    <div className="custom-library-preview-column">
                        {source ? <>
                            <CustomPreview source={source} name={name.trim() || '新组件'} ref={previewRef} onError={setPreviewError} />
                            <PropertyDefaults manifest={source.manifest} disabled={busy} change={manifest => setSource({ ...source, manifest })} />
                        </> : <EmptyState icon={<Boxes size={24} />} title="组件预览" description="生成后可在这里查看组件并试改公开属性。" />}
                    </div>
                </div>
                {action.error && <p role="alert" className="form-error">{action.error}</p>}
                <footer className="custom-library-actions custom-library-editor-footer">
                    <Button disabled={busy} onClick={requestClose}>取消创建</Button>
                    <Button variant={source ? 'primary' : 'default'} disabled={busy || !name.trim()} onClick={save}>
                        {action.busy ? '正在保存…' : source ? '保存草稿并编辑' : '创建空白组件'}
                    </Button>
                </footer>
            </DialogContent>
        </Dialog>
        {discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃新组件？" description="关闭会丢弃输入和本次生成的草稿。">
            <div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃并关闭</Button></div>
        </DialogContent></Dialog>}
    </>;
}
