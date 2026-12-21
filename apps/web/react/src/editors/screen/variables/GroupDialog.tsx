import { useId, useState } from 'react';
import { isPageVariableGroupWithin, pageVariableGroupKey } from '@w3d/variables';
import { Button, Dialog, DialogContent, FieldRow, Input } from '@w3d/ui';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { VariableGroupField } from './GroupField';

export type VariableGroupRequest = {
    mode: 'create' | 'edit' | 'delete';
    path: readonly string[];
};

export function VariableGroupDialog({ request, groups, disabled, close, save }: {
    request: VariableGroupRequest;
    groups: readonly (readonly string[])[];
    disabled: boolean;
    close: () => void;
    save: (name: string, parent: readonly string[]) => void;
}) {
    const { mode, path } = request;
    const initialName = mode === 'create' ? '' : path.at(-1) ?? '';
    const initialParent = mode === 'create' ? path : path.slice(0, -1);
    const [name, setName] = useState(initialName), [parent, setParent] = useState(initialParent), [error, setError] = useState('');
    const inputId = useId();
    const markDraftInput = useStagedDraftRegistration(name !== initialName || pageVariableGroupKey(parent) !== pageVariableGroupKey(initialParent), close);
    const parents = mode === 'edit' ? groups.filter(group => !isPageVariableGroupWithin(group, path)) : groups;
    const title = mode === 'create' ? (path.length ? '新建子分组' : '新建分组') : mode === 'edit' ? '编辑分组' : '删除分组';

    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title={title} description={mode === 'delete' ? `「${path.join(' / ')}」内的变量和子分组将移到上一级。` : undefined}
            onInputCapture={markDraftInput}>
            <form className="page-variable-group-form" onSubmit={event => {
                event.preventDefault();
                if (disabled || (mode !== 'delete' && !name.trim())) return;
                try {
                    save(name, parent);
                    close();
                } catch (reason) {
                    setError(reason instanceof Error ? reason.message : '分组修改失败');
                }
            }}>
                {mode !== 'delete' && <>
                    <FieldRow label="分组名称" htmlFor={inputId}>
                        <Input id={inputId} value={name} disabled={disabled} onChange={event => { setName(event.target.value); setError(''); }} />
                    </FieldRow>
                    <VariableGroupField label="上级分组" rootLabel="顶层" groups={parents} path={parent} disabled={disabled}
                        onChange={next => { setParent(next); setError(''); }} />
                </>}
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="dialog-actions">
                    <Button type="button" variant="secondary" onClick={close}>取消</Button>
                    <Button type="submit" variant={mode === 'delete' ? 'danger' : 'primary'} disabled={disabled || (mode !== 'delete' && !name.trim())}>
                        {mode === 'delete' ? '确认删除分组' : '保存分组'}
                    </Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>;
}
