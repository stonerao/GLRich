import { useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Textarea } from '@w3d/ui';
import { readToken } from '../../api/client';
import { CodeEditor } from '../../shared/code-editor';
import { useAction } from '../data/useResource';
import { assertActor } from '../organization/authority';
import { createCombination, updateCombination, type ComponentCombination } from './api';
import { emptyDefinition, hashCombinationDefinition, normalizeDefinition } from './model';

export function CombinationDefinitionDialog({ value, allowed, close, saved }: {
    value: ComponentCombination | null; allowed: boolean; close: () => void; saved: (value: ComponentCombination) => void;
}) {
    const [actor] = useState(readToken), [name, setName] = useState(value?.name || ''), [description, setDescription] = useState(value?.description || '');
    const [definition, setDefinition] = useState(() => JSON.stringify(value?.definition || emptyDefinition(), null, 2));
    const action = useAction();
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={value ? '编辑组件组合 JSON' : '新建组件组合'} description="定义包含组合边界与组件列表，保存为服务端草稿。">
        <form onSubmit={event => {
            event.preventDefault();
            void action.run(async () => {
                assertActor(actor, allowed);
                const parsed: unknown = JSON.parse(definition);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('定义 JSON 必须为对象');
                const data = { name: name.trim(), description, definition: normalizeDefinition(parsed) };
                const expectedDefinitionHash = value ? await hashCombinationDefinition(value.definition) : undefined;
                assertActor(actor, allowed);
                const result = value ? await updateCombination(value.id, { ...data, expectedDefinitionHash, expectedRevisionToken: value.revisionToken }) : await createCombination(data);
                assertActor(actor, allowed);
                return result;
            }, result => { saved(result); close(); });
        }}>
            <FormField label="组合名称">{props => <Input {...props} aria-label="组合名称" autoFocus required maxLength={120} value={name} disabled={action.busy || !allowed} onChange={event => setName(event.target.value)} />}</FormField>
            <FormField label="描述">{props => <Textarea {...props} aria-label="组合描述" rows={3} value={description} disabled={action.busy || !allowed} onChange={event => setDescription(event.target.value)} />}</FormField>
            <section className="combination-json"><h3>定义 JSON</h3><CodeEditor label="组合定义 JSON" language="json" value={definition} onChange={setDefinition} disabled={action.busy || !allowed} height={360} editorOptions={{ wordWrap: 'on', formatOnPaste: true }} /></section>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button type="submit" variant="primary" disabled={action.busy || !allowed || !name.trim()}>保存组合草稿</Button></div>
        </form>
    </DialogContent></Dialog>;
}
